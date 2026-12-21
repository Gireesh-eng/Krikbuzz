import {
  buildDeterministicCommentary,
  buildMatchContext,
  computeInningsScoreboard,
} from '../src/shared/cricket';
import type { BallRecord, ExtraType } from '../src/shared/types';
import {
  generateInningsSummary,
  generateLiveCommentary,
} from './ai';
import {
  ENABLE_SIMULATOR,
  MATCH_RESET_PAUSE_MS,
  SIMULATOR_INTERVAL_MS,
} from './config';
import { getDb } from './db';
import { pubsub } from './pubsub';
import {
  TEAM_A_BOWLERS,
  TEAM_A_SQUAD,
  TEAM_B_BOWLERS,
  TEAM_B_SQUAD,
} from './store';

interface DeliveryOutcome {
  isLegal: boolean;
  runsBatter: number;
  runsExtras: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
}

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'caught behind', 'run out'];

function rollDelivery(): DeliveryOutcome {
  const r = Math.random();
  if (r < 0.08) {
    return { isLegal: false, runsBatter: 0, runsExtras: 1, extraType: 'wide', isWicket: false, wicketType: null };
  }
  if (r < 0.12) {
    const bat = Math.random() < 0.35 ? 4 : Math.random() < 0.5 ? 1 : 0;
    return { isLegal: false, runsBatter: bat, runsExtras: 1, extraType: 'no-ball', isWicket: false, wicketType: null };
  }
  if (r < 0.175) {
    const wt = WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)];
    return { isLegal: true, runsBatter: 0, runsExtras: 0, extraType: null, isWicket: true, wicketType: wt };
  }
  if (r < 0.39) return { isLegal: true, runsBatter: 0, runsExtras: 0, extraType: null, isWicket: false, wicketType: null };
  if (r < 0.67) return { isLegal: true, runsBatter: 1, runsExtras: 0, extraType: null, isWicket: false, wicketType: null };
  if (r < 0.78) return { isLegal: true, runsBatter: 2, runsExtras: 0, extraType: null, isWicket: false, wicketType: null };
  if (r < 0.81) return { isLegal: true, runsBatter: 0, runsExtras: 1, extraType: 'leg-bye', isWicket: false, wicketType: null };
  if (r < 0.92) return { isLegal: true, runsBatter: 4, runsExtras: 0, extraType: null, isWicket: false, wicketType: null };
  return { isLegal: true, runsBatter: 6, runsExtras: 0, extraType: null, isWicket: false, wicketType: null };
}

class MatchSimulator {
  private nextTickTimer: NodeJS.Timeout | null = null;
  private resetTimer: NodeJS.Timeout | null = null;
  private stepping = false;

  private scheduleNext(matchId: string, delayMs = SIMULATOR_INTERVAL_MS): void {
    if (this.nextTickTimer) clearTimeout(this.nextTickTimer);
    if (!getDb().isSimulatorRunning()) return;
    this.nextTickTimer = setTimeout(() => {
      this.nextTickTimer = null;
      if (!getDb().isSimulatorRunning()) return;
      const startedAt = Date.now();
      this.step(matchId)
        .catch((err) => {
          console.error('[simulator] step error:', err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          if (getDb().isSimulatorRunning()) {
            const elapsedMs = Date.now() - startedAt;
            // Self-compensating ~3.0s cadence without ever bunching back-to-back after slow DB writes
            const nextDelay = Math.max(1000, SIMULATOR_INTERVAL_MS - elapsedMs);
            this.scheduleNext(matchId, nextDelay);
          }
        });
    }, delayMs);
  }

  start(matchId = 'demo'): void {
    getDb().setSimulatorRunning(true);
    this.broadcastStatus(matchId).catch(() => undefined);
    if (this.nextTickTimer) return;
    this.scheduleNext(matchId);
  }

  stop(matchId = 'demo'): void {
    getDb().setSimulatorRunning(false);
    if (this.nextTickTimer) {
      clearTimeout(this.nextTickTimer);
      this.nextTickTimer = null;
    }
    if (this.resetTimer) {
      clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }
    this.broadcastStatus(matchId).catch(() => undefined);
  }

  async boot(): Promise<void> {
    if (!ENABLE_SIMULATOR) return;
    const db = getDb();
    const match = await db.getMatch('demo');
    if (match?.status === 'completed') {
      console.log('[simulator] demo match was left completed before restart — resetting to start a fresh match.');
      await this.reset('demo');
    }
    const balls = await db.getAllBallsForMatch('demo');
    if (balls.length === 0) {
      for (let i = 0; i < 4; i++) {
        await this.emitSingleBall('demo', { skipAsyncLlm: true });
      }
    }
    this.start('demo');
  }

  async reset(matchId = 'demo'): Promise<void> {
    if (this.resetTimer) {
      clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }
    const updated = await getDb().resetMatch(matchId);
    pubsub.publish(matchId, {
      type: 'match_reset',
      matchId,
      loopCount: updated.loopCount,
    });
    await this.broadcastStatus(matchId);
  }

  private async broadcastStatus(matchId: string): Promise<void> {
    const db = getDb();
    const match = await db.getMatch(matchId);
    const ctx = await db.getMatchContext(matchId);
    if (!match || !ctx) return;
    pubsub.publish(matchId, {
      type: 'match_status',
      matchId,
      status: match.status,
      simulatorRunning: db.isSimulatorRunning(),
      resultText: ctx.resultText,
    });
  }

  async step(matchId = 'demo'): Promise<BallRecord | null> {
    if (this.stepping) return null;
    this.stepping = true;
    try {
      return await this.emitSingleBall(matchId);
    } finally {
      this.stepping = false;
    }
  }

  private async emitSingleBall(matchId: string, opts?: { skipAsyncLlm?: boolean }): Promise<BallRecord | null> {
    const db = getDb();
    const match = await db.getMatch(matchId);
    if (!match) return null;
    if (match.status === 'completed') {
      // Self-heal if match is completed with no pending reset timer (e.g. after restart or manual step)
      if (db.isSimulatorRunning() && !this.resetTimer) {
        this.resetTimer = setTimeout(() => {
          this.resetTimer = null;
          if (getDb().isSimulatorRunning()) {
            this.reset(matchId).catch((err) => {
              console.error('[simulator] reset error:', err instanceof Error ? err.message : String(err));
            });
          }
        }, MATCH_RESET_PAUSE_MS);
      }
      return null;
    }

    if (match.status === 'innings_break') {
      await db.updateMatch(matchId, {
        status: 'live',
        currentInnings: 2,
        striker: TEAM_B_SQUAD[0],
        nonStriker: TEAM_B_SQUAD[1],
        bowler: TEAM_A_BOWLERS[0],
        nextBatterIdx: 2,
        lastBowlerIdx: 0,
      });
      await this.broadcastStatus(matchId);
      return null;
    }

    const allBalls = await db.getAllBallsForMatch(matchId, match);
    const inn1Balls = allBalls.filter((b) => b.innings === 1);
    const currentInnBalls = allBalls.filter((b) => b.innings === match.currentInnings);

    const legalBallsSoFar = currentInnBalls.reduce((sum, b) => sum + (b.isLegal ? 1 : 0), 0);
    const over = Math.floor(legalBallsSoFar / 6) + 1;
    const ballInOver = (legalBallsSoFar % 6) + 1;

    const battingSquad = match.currentInnings === 1 ? TEAM_A_SQUAD : TEAM_B_SQUAD;
    const bowlingOrder = match.currentInnings === 1 ? TEAM_B_BOWLERS : TEAM_A_BOWLERS;

    const batter = match.striker || battingSquad[0];
    const nonStriker = match.nonStriker || battingSquad[1];
    const bowler = match.bowler || bowlingOrder[(over - 1) % bowlingOrder.length];

    const outcome = rollDelivery();
    const totalRuns = outcome.runsBatter + outcome.runsExtras;
    const target =
      match.currentInnings === 2
        ? inn1Balls.reduce((sum, b) => sum + b.totalRuns, 0) + 1
        : null;

    const nextSeq = allBalls.length > 0 ? allBalls[allBalls.length - 1].seq + 1 : 1;
    const nextInnBalls = [...currentInnBalls, { totalRuns, isLegal: outcome.isLegal, isWicket: outcome.isWicket }];
    const scoreboard = computeInningsScoreboard({
      inningsBalls: nextInnBalls,
      innings: match.currentInnings,
      maxOvers: match.maxOvers,
      teamA: match.teamA,
      teamB: match.teamB,
      target,
    });

    const deterministicComment = buildDeterministicCommentary({
      over,
      ballInOver,
      batter,
      bowler,
      runsBatter: outcome.runsBatter,
      runsExtras: outcome.runsExtras,
      extraType: outcome.extraType,
      totalRuns,
      isWicket: outcome.isWicket,
      wicketType: outcome.wicketType,
    });

    const ball: BallRecord = {
      seq: nextSeq,
      matchId,
      innings: match.currentInnings,
      over,
      ballInOver,
      isLegal: outcome.isLegal,
      runsBatter: outcome.runsBatter,
      runsExtras: outcome.runsExtras,
      extraType: outcome.extraType,
      totalRuns,
      isWicket: outcome.isWicket,
      wicketType: outcome.wicketType,
      batter,
      bowler,
      commentary: deterministicComment,
      scoreboard,
      createdAt: new Date().toISOString(),
    };

    let nextStriker = batter;
    let nextNonStriker = nonStriker;
    let nextBatterIdx = match.nextBatterIdx;
    let nextBowler = bowler;
    let lastBowlerIdx = match.lastBowlerIdx;

    if (outcome.isWicket) {
      if (nextBatterIdx < battingSquad.length) {
        nextStriker = battingSquad[nextBatterIdx];
        nextBatterIdx += 1;
      }
    } else if (outcome.runsBatter % 2 === 1 || (outcome.extraType === 'leg-bye' && outcome.runsExtras % 2 === 1)) {
      nextStriker = nonStriker;
      nextNonStriker = batter;
    }

    const overCompleted = outcome.isLegal && ballInOver === 6;
    if (overCompleted) {
      const tmp = nextStriker;
      nextStriker = nextNonStriker;
      nextNonStriker = tmp;
      lastBowlerIdx = (lastBowlerIdx + 1) % bowlingOrder.length;
      nextBowler = bowlingOrder[lastBowlerIdx];
    }

    const inningsEnded =
      scoreboard.wickets >= 10 ||
      scoreboard.legalBalls >= match.maxOvers * 6 ||
      (target !== null && scoreboard.runs >= target);

    const updatedMatchPatch = {
      striker: nextStriker,
      nonStriker: nextNonStriker,
      bowler: nextBowler,
      nextBatterIdx,
      lastBowlerIdx,
    };

    // Persist ball + match state in parallel (eliminates sequential Supabase round trips)
    await Promise.all([
      db.insertBall(ball),
      db.updateMatch(matchId, updatedMatchPatch, match),
    ]);

    const nextAllBalls = [...allBalls, ball];
    const context = buildMatchContext({
      matchId: match.id,
      title: match.title,
      teamA: match.teamA,
      teamB: match.teamB,
      status: match.status,
      currentInnings: match.currentInnings,
      maxOvers: match.maxOvers,
      balls: nextAllBalls,
      activeStrikerName: nextStriker,
      activeNonStrikerName: nextNonStriker,
      activeBowlerName: nextBowler,
    });

    // IMMEDIATELY broadcast ball with full in-memory context — zero extra DB round trips!
    pubsub.publish(matchId, {
      type: 'ball',
      seq: ball.seq,
      matchId,
      ball,
      scoreboard,
      context,
    });

    // Score predictions when the 6th legal ball finishes an over OR innings ends
    if (overCompleted || inningsEnded) {
      const { scoredCount, leaderboard } = await db.scoreOverPredictions(
        matchId,
        ball.innings,
        ball.over
      );
      if (scoredCount > 0 || leaderboard.length > 0) {
        pubsub.publish(matchId, {
          type: 'leaderboard_update',
          matchId,
          innings: ball.innings,
          over: ball.over,
          leaderboard,
        });
      }
    }

    // Fire-and-forget async LLM commentary enrichment
    if (!opts?.skipAsyncLlm) {
      generateLiveCommentary(ball)
        .then(async (commentary) => {
          if (commentary && commentary !== ball.commentary) {
            await db.updateBallCommentary(matchId, ball.seq, commentary);
            pubsub.publish(matchId, {
              type: 'commentary_update',
              matchId,
              seq: ball.seq,
              commentary,
            });
          }
        })
        .catch(() => undefined);
    }

    if (inningsEnded) {
      const completedInnContext = await db.getMatchContext(matchId, ball.innings);
      if (completedInnContext) {
        generateInningsSummary(completedInnContext)
          .then(async (highlights) => {
            const saved = await db.saveInningsSummary(matchId, ball.innings, highlights);
            pubsub.publish(matchId, {
              type: 'innings_summary',
              matchId,
              innings: saved.innings,
              highlights: saved.highlights,
              createdAt: saved.createdAt,
            });
          })
          .catch(() => undefined);
      }

      if (match.currentInnings === 1) {
        await db.updateMatch(matchId, { status: 'innings_break' });
        await this.broadcastStatus(matchId);
      } else {
        await db.updateMatch(matchId, { status: 'completed' });
        await this.broadcastStatus(matchId);
        if (this.resetTimer) clearTimeout(this.resetTimer);
        this.resetTimer = setTimeout(() => {
          this.resetTimer = null;
          if (getDb().isSimulatorRunning()) {
            this.reset(matchId).catch(() => undefined);
          }
        }, MATCH_RESET_PAUSE_MS);
      }
    }

    return ball;
  }
}

export const simulator = new MatchSimulator();
