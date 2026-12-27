import type {
  BallRecord,
  BatterStats,
  BowlerStats,
  ExtraType,
  FallOfWicket,
  MatchContext,
  MatchStatus,
  OverRunSummary,
  PredictionBucket,
  ScoreboardSnapshot,
} from './types';

export const BUCKET_ORDER: PredictionBucket[] = ['0-5', '6-10', '11+'];

/**
 * Formats legal ball count into standard cricket overs notation (e.g. 27 -> "4.3", 6 -> "1.0").
 */
export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safe / 6);
  const balls = safe % 6;
  return `${completedOvers}.${balls}`;
}

/**
 * Formats the display over label for an individual delivery so the 6th legal ball
 * displays as the completed over (e.g. "1.0", "2.0") instead of "0.6" / "1.6".
 * Extras bowled after 5 legal balls stay at ".5" (never ".6").
 */
export function formatBallOverLabel(ball: {
  over: number;
  ballInOver: number;
  isLegal: boolean;
  scoreboard?: { overs: string } | null;
}): string {
  if (ball.scoreboard?.overs) {
    return ball.scoreboard.overs;
  }
  if (ball.ballInOver >= 6) {
    return ball.isLegal ? `${ball.over}.0` : `${Math.max(0, ball.over - 1)}.5`;
  }
  return `${Math.max(0, ball.over - 1)}.${Math.max(0, ball.ballInOver)}`;
}

/**
 * Computes run rate as runs per over, rounded to 2 decimal places.
 */
export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number((runs / (legalBalls / 6)).toFixed(2));
}

/**
 * Computes the prediction bucket for a given over's total runs.
 */
export function bucketForRuns(overRuns: number): PredictionBucket {
  if (overRuns <= 5) return '0-5';
  if (overRuns <= 10) return '6-10';
  return '11+';
}

/**
 * Scores a prediction against the actual over runs:
 * Exact bucket match = 10 pts, adjacent bucket = 3 pts, far bucket = 0 pts.
 */
export function scorePrediction(predicted: PredictionBucket, actualRuns: number): {
  points: number;
  actualBucket: PredictionBucket;
  outcome: 'exact' | 'adjacent' | 'miss';
} {
  const actualBucket = bucketForRuns(actualRuns);
  const predIdx = BUCKET_ORDER.indexOf(predicted);
  const actualIdx = BUCKET_ORDER.indexOf(actualBucket);
  const distance = Math.abs(predIdx - actualIdx);
  if (distance === 0) {
    return { points: 10, actualBucket, outcome: 'exact' };
  }
  if (distance === 1) {
    return { points: 3, actualBucket, outcome: 'adjacent' };
  }
  return { points: 0, actualBucket, outcome: 'miss' };
}

/**
 * Returns the compact display token for a ball in the recent-balls strip.
 * Examples: "0", "1", "4", "6", "W", "1wd", "2nb", "1lb"
 */
export function formatBallBadge(ball: Pick<BallRecord, 'runsBatter' | 'runsExtras' | 'extraType' | 'isWicket' | 'totalRuns'>): string {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'wide') return ball.totalRuns > 1 ? `${ball.totalRuns}wd` : 'wd';
  if (ball.extraType === 'no-ball') return ball.totalRuns > 1 ? `${ball.totalRuns}nb` : 'nb';
  if (ball.extraType === 'bye') return `${ball.runsExtras}b`;
  if (ball.extraType === 'leg-bye') return `${ball.runsExtras}lb`;
  return String(ball.totalRuns);
}

/**
 * Determines whether a prediction for (innings, targetOver) is locked.
 * Overs are 1-indexed (Over 1, Over 2, ... Over maxOvers).
 * A target over is locked if:
 *  - targetOver is out of valid bounds (1..maxOvers)
 *  - targetInnings < currentInnings
 *  - any ball for (targetInnings, targetOver) has already been recorded
 *  - in the same innings, the current active over has started and targetOver <= currentOver
 */
export function isPredictionLocked(params: {
  targetInnings: number;
  targetOver: number;
  currentInnings: number;
  maxOvers: number;
  balls: Array<Pick<BallRecord, 'innings' | 'over' | 'isLegal'>>;
}): { locked: boolean; reason: string | null } {
  const { targetInnings, targetOver, currentInnings, maxOvers, balls } = params;
  if (!Number.isInteger(targetOver) || targetOver < 1 || targetOver > maxOvers) {
    return { locked: true, reason: `Over must be between 1 and ${maxOvers}.` };
  }
  if (targetInnings < currentInnings) {
    return { locked: true, reason: 'This innings has already ended.' };
  }
  if (targetInnings > 2) {
    return { locked: true, reason: 'Invalid innings.' };
  }
  const hasBallInTarget = balls.some((b) => b.innings === targetInnings && b.over === targetOver);
  if (hasBallInTarget) {
    return { locked: true, reason: `Over ${targetOver} has already started.` };
  }
  if (targetInnings === currentInnings) {
    const inningsBalls = balls.filter((b) => b.innings === currentInnings);
    const maxOverStarted = inningsBalls.reduce((max, b) => Math.max(max, b.over), 0);
    if (maxOverStarted > 0 && targetOver <= maxOverStarted) {
      return { locked: true, reason: `Over ${targetOver} is already closed.` };
    }
  }
  return { locked: false, reason: null };
}

/**
 * Returns the next open (unlocked) 1-indexed over for predictions.
 */
export function getNextOpenOver(params: {
  currentInnings: number;
  maxOvers: number;
  balls: Array<Pick<BallRecord, 'innings' | 'over' | 'isLegal'>>;
}): { innings: number; over: number } | null {
  const { currentInnings, maxOvers, balls } = params;
  for (let over = 1; over <= maxOvers; over++) {
    const check = isPredictionLocked({
      targetInnings: currentInnings,
      targetOver: over,
      currentInnings,
      maxOvers,
      balls,
    });
    if (!check.locked) {
      return { innings: currentInnings, over };
    }
  }
  if (currentInnings === 1) {
    return { innings: 2, over: 1 };
  }
  return null;
}

/**
 * Computes scoreboard snapshot for a given innings from ordered ball records.
 */
export function computeInningsScoreboard(params: {
  inningsBalls: Array<Pick<BallRecord, 'totalRuns' | 'isLegal' | 'isWicket'>>;
  innings: number;
  maxOvers: number;
  teamA: string;
  teamB: string;
  target: number | null;
}): ScoreboardSnapshot {
  const { inningsBalls, innings, maxOvers, teamA, teamB, target } = params;
  const runs = inningsBalls.reduce((sum, b) => sum + b.totalRuns, 0);
  const wickets = inningsBalls.reduce((sum, b) => sum + (b.isWicket ? 1 : 0), 0);
  const legalBalls = inningsBalls.reduce((sum, b) => sum + (b.isLegal ? 1 : 0), 0);
  const overs = formatOvers(legalBalls);
  const runRate = calculateRunRate(runs, legalBalls);
  const totalBallsInInnings = maxOvers * 6;
  const ballsRemaining = Math.max(0, totalBallsInInnings - legalBalls);
  const runsNeeded = target !== null ? Math.max(0, target - runs) : null;
  const requiredRunRate =
    target !== null && ballsRemaining > 0 && runsNeeded !== null && runsNeeded > 0
      ? Number((runsNeeded / (ballsRemaining / 6)).toFixed(2))
      : target !== null && runsNeeded === 0
      ? 0
      : null;

  return {
    innings,
    runs,
    wickets,
    legalBalls,
    overs,
    runRate,
    target,
    requiredRunRate,
    runsNeeded,
    ballsRemaining,
    battingTeam: innings === 1 ? teamA : teamB,
    bowlingTeam: innings === 1 ? teamB : teamA,
  };
}

/**
 * Deterministic SQL-aggregate-style MatchContext computation used by:
 *  - Scorecards & headers
 *  - Grounded "Ask the Match" Q&A (prevents LLM arithmetic hallucinations)
 *  - Innings Summaries
 */
export function buildMatchContext(params: {
  matchId: string;
  title: string;
  teamA: string;
  teamB: string;
  status: MatchStatus;
  currentInnings: number;
  maxOvers: number;
  balls: BallRecord[];
  activeStrikerName?: string | null;
  activeNonStrikerName?: string | null;
  activeBowlerName?: string | null;
  targetInnings?: number;
}): MatchContext {
  const {
    matchId,
    title,
    teamA,
    teamB,
    status,
    currentInnings,
    maxOvers,
    balls,
    activeStrikerName,
    activeNonStrikerName,
    activeBowlerName,
    targetInnings,
  } = params;

  const inn = targetInnings ?? currentInnings;
  const sortedBalls = [...balls].sort((a, b) => a.seq - b.seq);
  const inn1Balls = sortedBalls.filter((b) => b.innings === 1);
  const inn2Balls = sortedBalls.filter((b) => b.innings === 2);

  const inn1Score =
    inn1Balls.length > 0 || currentInnings >= 2
      ? (() => {
          const s = computeInningsScoreboard({
            inningsBalls: inn1Balls,
            innings: 1,
            maxOvers,
            teamA,
            teamB,
            target: null,
          });
          return { runs: s.runs, wickets: s.wickets, overs: s.overs, runRate: s.runRate };
        })()
      : null;

  const target = inn === 2 && inn1Score ? inn1Score.runs + 1 : null;
  const focusBalls = inn === 1 ? inn1Balls : inn2Balls;
  const scoreboard = computeInningsScoreboard({
    inningsBalls: focusBalls,
    innings: inn,
    maxOvers,
    teamA,
    teamB,
    target,
  });

  // Aggregate batting stats
  const batterMap = new Map<string, BatterStats>();
  const ensureBatter = (name: string) => {
    let entry = batterMap.get(name);
    if (!entry) {
      entry = {
        name,
        runs: 0,
        ballsFaced: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        dismissal: null,
      };
      batterMap.set(name, entry);
    }
    return entry;
  };

  // Aggregate bowling stats
  const bowlerMap = new Map<string, BowlerStats>();
  const ensureBowler = (name: string) => {
    let entry = bowlerMap.get(name);
    if (!entry) {
      entry = {
        name,
        legalBalls: 0,
        overs: '0.0',
        maidens: 0,
        runsConceded: 0,
        wickets: 0,
        economy: 0,
      };
      bowlerMap.set(name, entry);
    }
    return entry;
  };

  // Fall of wickets and over summaries
  const fallOfWickets: FallOfWicket[] = [];
  const overMap = new Map<number, OverRunSummary>();
  const bowlerOverRuns = new Map<string, { runs: number; legalBalls: number; bowler: string }>();

  let runningRuns = 0;
  let runningWickets = 0;
  let runningLegalBalls = 0;

  for (const ball of focusBalls) {
    runningRuns += ball.totalRuns;
    if (ball.isLegal) runningLegalBalls += 1;

    const batter = ensureBatter(ball.batter);
    batter.runs += ball.runsBatter;
    if (ball.extraType !== 'wide') {
      batter.ballsFaced += 1;
    }
    if (ball.runsBatter === 4) batter.fours += 1;
    if (ball.runsBatter === 6) batter.sixes += 1;
    batter.strikeRate =
      batter.ballsFaced > 0 ? Number(((batter.runs / batter.ballsFaced) * 100).toFixed(1)) : 0;

    const bowler = ensureBowler(ball.bowler);
    // Byes/leg-byes are not charged to bowler
    const bowlerCharged =
      ball.extraType === 'bye' || ball.extraType === 'leg-bye' ? 0 : ball.totalRuns;
    bowler.runsConceded += bowlerCharged;
    if (ball.isLegal) bowler.legalBalls += 1;
    if (ball.isWicket) {
      runningWickets += 1;
      batter.isOut = true;
      batter.dismissal =
        ball.wicketType === 'run out'
          ? 'run out'
          : `${ball.wicketType || 'out'} b ${ball.bowler}`;
      if (ball.wicketType !== 'run out') {
        bowler.wickets += 1;
      }
      fallOfWickets.push({
        wicketNumber: runningWickets,
        runs: runningRuns,
        overs: formatOvers(runningLegalBalls),
        batter: ball.batter,
        bowler: ball.bowler,
        wicketType: ball.wicketType || 'out',
      });
    }
    bowler.overs = formatOvers(bowler.legalBalls);
    bowler.economy = calculateRunRate(bowler.runsConceded, bowler.legalBalls);

    // Over-by-over summary
    let overEntry = overMap.get(ball.over);
    if (!overEntry) {
      overEntry = {
        innings: ball.innings,
        over: ball.over,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        isComplete: false,
        balls: [],
      };
      overMap.set(ball.over, overEntry);
    }
    overEntry.runs += ball.totalRuns;
    if (ball.isWicket) overEntry.wickets += 1;
    if (ball.isLegal) overEntry.legalBalls += 1;
    overEntry.isComplete = overEntry.legalBalls >= 6;
    overEntry.balls.push(formatBallBadge(ball));

    const bOverKey = `${ball.over}:${ball.bowler}`;
    const bOver = bowlerOverRuns.get(bOverKey) || { runs: 0, legalBalls: 0, bowler: ball.bowler };
    bOver.runs += bowlerCharged;
    if (ball.isLegal) bOver.legalBalls += 1;
    bowlerOverRuns.set(bOverKey, bOver);
  }

  // Compute maidens
  for (const bOver of bowlerOverRuns.values()) {
    if (bOver.legalBalls >= 6 && bOver.runs === 0) {
      const bw = bowlerMap.get(bOver.bowler);
      if (bw) bw.maidens += 1;
    }
  }

  // Ensure crease players appear even before facing a ball
  if (activeStrikerName && inn === currentInnings) ensureBatter(activeStrikerName);
  if (activeNonStrikerName && inn === currentInnings) ensureBatter(activeNonStrikerName);
  if (activeBowlerName && inn === currentInnings) ensureBowler(activeBowlerName);

  const battingStats = [...batterMap.values()].map((b) => ({
    ...b,
    isStriker: inn === currentInnings && b.name === activeStrikerName && !b.isOut,
    isAtCrease:
      inn === currentInnings &&
      !b.isOut &&
      (b.name === activeStrikerName || b.name === activeNonStrikerName),
  }));

  const bowlingStats = [...bowlerMap.values()].map((b) => ({
    ...b,
    isCurrent: inn === currentInnings && b.name === activeBowlerName,
  }));

  const currentStriker =
    (activeStrikerName ? battingStats.find((b) => b.name === activeStrikerName) : null) ??
    battingStats.find((b) => !b.isOut) ??
    null;
  const currentNonStriker =
    (activeNonStrikerName ? battingStats.find((b) => b.name === activeNonStrikerName) : null) ??
    battingStats.find((b) => !b.isOut && b.name !== currentStriker?.name) ??
    null;
  const currentBowler =
    (activeBowlerName ? bowlingStats.find((b) => b.name === activeBowlerName) : null) ??
    bowlingStats[bowlingStats.length - 1] ??
    null;

  // Compute match result if completed
  let resultText: string | null = null;
  if (status === 'completed' && inn1Score) {
    const inn2Scoreboard = computeInningsScoreboard({
      inningsBalls: inn2Balls,
      innings: 2,
      maxOvers,
      teamA,
      teamB,
      target: inn1Score.runs + 1,
    });
    if (inn2Scoreboard.runs > inn1Score.runs) {
      const wicketsLeft = Math.max(0, 10 - inn2Scoreboard.wickets);
      resultText = `${teamB} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
    } else if (inn2Scoreboard.runs < inn1Score.runs) {
      const runMargin = inn1Score.runs - inn2Scoreboard.runs;
      resultText = `${teamA} won by ${runMargin} run${runMargin === 1 ? '' : 's'}`;
    } else {
      resultText = 'Match tied';
    }
  } else if (status === 'innings_break' && inn1Score) {
    resultText = `Innings break: ${teamB} need ${inn1Score.runs + 1} runs to win`;
  } else if (currentInnings === 2 && target !== null && scoreboard.runsNeeded !== null && scoreboard.ballsRemaining !== null && status !== 'completed') {
    resultText = `${teamB} need ${scoreboard.runsNeeded} run${scoreboard.runsNeeded === 1 ? '' : 's'} in ${scoreboard.ballsRemaining} ball${scoreboard.ballsRemaining === 1 ? '' : 's'}`;
  }

  return {
    matchId,
    title,
    teamA,
    teamB,
    status,
    maxOvers,
    scoreboard,
    innings1Score: inn1Score,
    battingStats,
    bowlingStats,
    recentBalls: sortedBalls.slice(-12),
    fallOfWickets,
    overByOverRuns: [...overMap.values()].sort((a, b) => a.over - b.over),
    currentStriker,
    currentNonStriker,
    currentBowler,
    resultText,
  };
}

/**
 * Deterministic zero-gap, zero-duplicate merge for WebSocket reconnect replay.
 * Given historical replay balls and buffered live events, produces a strictly ascending,
 * deduplicated list starting after `sinceSeq`.
 */
export function mergeReplayAndLive<T extends { seq: number }>(
  replay: T[],
  liveBuffer: T[],
  sinceSeq = 0
): { events: T[]; lastSentSeq: number } {
  const seen = new Set<number>();
  let lastSentSeq = sinceSeq;
  const events: T[] = [];

  for (const item of [...replay].sort((a, b) => a.seq - b.seq)) {
    if (item.seq > lastSentSeq && !seen.has(item.seq)) {
      seen.add(item.seq);
      events.push(item);
      lastSentSeq = item.seq;
    }
  }

  for (const item of [...liveBuffer].sort((a, b) => a.seq - b.seq)) {
    if (item.seq > lastSentSeq && !seen.has(item.seq)) {
      seen.add(item.seq);
      events.push(item);
      lastSentSeq = item.seq;
    }
  }

  return { events, lastSentSeq };
}

/**
 * Stable FNV-style hash for reproducible template selection without Math.random().
 */
function stableCommentaryHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickVariant(
  templates: string[],
  seed: string,
  rotationOffset: number
): string {
  if (templates.length === 0) return '';
  if (templates.length === 1) return templates[0];
  const base = stableCommentaryHash(seed);
  const idx = (base + Math.abs(Math.floor(rotationOffset))) % templates.length;
  return templates[idx];
}

function shortSurname(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return parts[parts.length - 1] || fullName;
}

/**
 * Generates varied, context-aware, strictly data-grounded single-line commentary for a ball.
 * Uses deterministic hashing (zero Math.random(), zero LLM quota burn) so consecutive identical
 * outcomes like 1 run, 2 runs, or dots read like a real broadcast instead of repeating one template.
 */
export function buildDeterministicCommentary(ball: {
  seq?: number;
  innings?: number;
  over: number;
  ballInOver: number;
  maxOvers?: number;
  isLegal?: boolean;
  batter: string;
  bowler: string;
  runsBatter: number;
  runsExtras: number;
  extraType: ExtraType;
  totalRuns: number;
  isWicket: boolean;
  wicketType: string | null;
  scoreboard?: ScoreboardSnapshot | null;
  batterRunsAfter?: number | null;
}): string {
  const isLegal = ball.isLegal ?? (ball.extraType !== 'wide' && ball.extraType !== 'no-ball');
  const ballLabel = formatBallOverLabel({
    over: ball.over,
    ballInOver: ball.ballInOver,
    isLegal,
    scoreboard: ball.scoreboard ?? null,
  });

  const bat = ball.batter;
  const bowl = ball.bowler;
  const batShort = shortSurname(bat);
  const sb = ball.scoreboard ?? null;
  const maxOvers = ball.maxOvers ?? 5;
  const isFirstBallOfInnings = ball.over === 1 && ball.ballInOver === 1 && isLegal;
  const isFinalOver = ball.over >= maxOvers;
  const isChase = sb !== null && sb.target !== null;
  const isWinningHit = isChase && sb.runsNeeded === 0 && !ball.isWicket;
  const isTightChase =
    isChase &&
    sb.runsNeeded !== null &&
    sb.runsNeeded > 0 &&
    sb.ballsRemaining !== null &&
    sb.ballsRemaining > 0 &&
    sb.ballsRemaining <= 12;

  const seqNum = ball.seq ?? (ball.innings ?? 1) * 100 + ball.over * 10 + ball.ballInOver;
  // Outcome-stable seed + sequential offset guarantees consecutive identical outcomes rotate cleanly without repeating
  const seed = `${ball.extraType ?? 'reg'}|${ball.runsBatter}|${ball.totalRuns}|${ball.isWicket ? ball.wicketType ?? 'w' : 'nw'}`;
  const offset = seqNum;

  let line = '';

  if (ball.isWicket) {
    const wt = (ball.wicketType || 'caught').toLowerCase();
    if (wt === 'bowled') {
      line = pickVariant(
        [
          `BOWLED HIM! ${bowl} skids one past the bat of ${bat} and rattles the stumps!`,
          `TIMBER! ${bowl} breaks straight through ${bat}'s defense and sends the bails flying.`,
          `Clean bowled! Too quick and full from ${bowl}, and ${bat} has to walk back.`,
          `Right through the gate! ${bowl} nails the base of the stumps to dismiss ${bat}.`,
          `What a delivery from ${bowl}! Beats ${bat} all ends up and crashes into middle stump.`,
          `Stumps everywhere! ${bat} swings early and ${bowl} collects a vital scalp.`,
        ],
        seed,
        offset
      );
    } else if (wt === 'lbw') {
      line = pickVariant(
        [
          `LBW! ${bowl} traps ${bat} dead in front, finger goes straight up.`,
          `Plumb! ${bat} misses the flick off ${bowl} and is pinned right in line.`,
          `Huge appeal and OUT! ${bowl} gets it to nip back onto ${bat}'s pads.`,
          `Dead in front of middle! ${bat} loses the battle against a sharp yorker from ${bowl}.`,
          `Big breakthrough! ${bowl} beats the inside edge and the umpire has no hesitation.`,
        ],
        seed,
        offset
      );
    } else if (wt === 'caught behind') {
      line = pickVariant(
        [
          `CAUGHT BEHIND! ${bowl} draws a thin edge from ${bat} and the keeper makes no mistake.`,
          `Nick! ${bat} chases a wider one from ${bowl} and it flies straight into the gloves.`,
          `Keeper takes a crisp catch! ${bowl} finds just enough seam movement to undo ${bat}.`,
          `Feather touch and gone! ${bat} walks after glancing ${bowl} through to the keeper.`,
          `Got him strangled behind! Smart line outside off from ${bowl} removes ${bat}.`,
        ],
        seed,
        offset
      );
    } else if (wt === 'run out') {
      line = pickVariant(
        [
          `RUN OUT! A huge mix-up in the middle and ${bat} is caught well short of the crease.`,
          `Direct hit, run out! Sharp fielding breaks the stand and ${bat} has to depart.`,
          `Run out! Heartbreak for ${batShort} as a chancy single turns fatal with the throw nailing the stumps.`,
          `Run out! Desperate dive from ${bat} fails to beat the quick relay into the keeper.`,
          `Brilliant awareness in the ring! ${bat} is run out pushing for a risky extra run.`,
        ],
        seed,
        offset
      );
    } else if (wt === 'stumped') {
      line = pickVariant(
        [
          `STUMPED! ${bat} dances down to ${bowl}, misses completely, and the bails are off in a flash.`,
          `Clever change of pace from ${bowl}! ${bat} is stranded outside the crease.`,
          `Lightning glovework! ${bat} loses balance charging ${bowl} and pays the price.`,
        ],
        seed,
        offset
      );
    } else {
      line = pickVariant(
        [
          `CAUGHT! ${bat} mistimes ${bowl} high into the night sky and the fielder settles nicely under it.`,
          `WICKET! ${bat} picks out the man in the deep off ${bowl} and has to walk.`,
          `In the air and taken! ${bowl} holds the nerve and forces the false stroke from ${bat}.`,
          `Safe hands! ${bat} tries to clear the ring off ${bowl} but only finds the fielder.`,
          `Straight down his throat! Soft dismissal as ${bat} hands ${bowl} a crucial wicket.`,
          `Big strike for the bowling side! ${bat} fails to get hold of the pull and ${bowl} celebrates.`,
        ],
        seed,
        offset
      );
    }
  } else if (ball.extraType === 'wide') {
    const extraLabel = ball.totalRuns === 1 ? '1 extra run' : `${ball.totalRuns} extra runs`;
    const extraGo = ball.totalRuns === 1 ? 'goes' : 'go';
    const extraBe = ball.totalRuns === 1 ? 'is' : 'are';
    line = pickVariant(
      [
        `Wide ball. ${bowl} slips it down the leg side, ${extraLabel} gifted away.`,
        `Drifts outside the tramline! ${bowl} loses the line and ${extraLabel} ${extraGo} on the board.`,
        `Too wide outside off from ${bowl}, called immediately as ${extraLabel} ${extraBe} added.`,
        `Bonus run for the batting side as ${bowl} fires a stray delivery wide of ${batShort}.`,
        `Pressure showing slightly, ${bowl} misses the mark and concedes a wide.`,
        `Spilled well beyond reach by ${bowl}, easy ${extraLabel} without losing a ball.`,
      ],
      seed,
      offset
    );
  } else if (ball.extraType === 'no-ball') {
    if (ball.runsBatter >= 4) {
      line = pickVariant(
        [
          `NO BALL and slammed for ${ball.runsBatter}! ${bowl} oversteps and ${bat} makes it hurt (${ball.totalRuns} total).`,
          `Double trouble! ${bowl} crosses the line and ${bat} dispatches it for ${ball.runsBatter} (${ball.totalRuns} off the ball).`,
          `Costly error from ${bowl}! Overstepped and punished by ${bat} for ${ball.runsBatter} runs.`,
        ],
        seed,
        offset
      );
    } else if (ball.runsBatter > 0) {
      line = pickVariant(
        [
          `No ball! ${bowl} oversteps the popping crease while ${bat} steals ${ball.runsBatter} (${ball.totalRuns} total).`,
          `Front foot over the line from ${bowl}, ${bat} tucks away ${ball.runsBatter} to add ${ball.totalRuns} in all.`,
          `Extra delivery coming up as ${bowl} oversteps, ${totalRunPhrase(ball.totalRuns)} added to the score.`,
        ],
        seed,
        offset
      );
    } else {
      line = pickVariant(
        [
          `No ball! ${bowl} oversteps the crease, 1 extra run and the ball has to be rebowled.`,
          `Buzzer sounds! ${bowl} pushed the front foot too far, handing over a bonus run.`,
          `Overstepped by ${bowl}. Unforced extra keeps the over going.`,
          `Front-foot no ball from ${bowl}, one free run added to the total.`,
        ],
        seed,
        offset
      );
    }
  } else if (ball.runsBatter === 6) {
    line = pickVariant(
      [
        `SIX! ${bat} launches ${bowl} miles over long-on, pure timing off the sweet spot.`,
        `Boom! ${bat} clears the front leg and hammers ${bowl} deep into the stands.`,
        `Maximum! A clean swing of the bat from ${bat} sends ${bowl} sailing over cow corner.`,
        `Gone all the way! ${bat} picks up the length early and deposits ${bowl} beyond the rope.`,
        `What a strike! ${bat} reads the slower ball from ${bowl} and muscles it flat for six.`,
        `Monstrous hit! The ball barely stays in the stadium after ${bat} connects with ${bowl}.`,
        `Up and over! Effortless pick-up shot by ${bat} off ${bowl} for half a dozen.`,
      ],
      seed,
      offset
    );
  } else if (ball.runsBatter === 4) {
    line = pickVariant(
      [
        `FOUR! ${bat} leans into the drive off ${bowl} and threads the covers to perfection.`,
        `Cracking shot! ${bat} rocks back and punches ${bowl} racing past point to the rope.`,
        `Boundary! Clean pick-up off the pads from ${bat}, zero chance for the deep fielder.`,
        `Pierced the gap! ${bat} waits on ${bowl} and guides it fine past short third for four.`,
        `Shot of the over! Full face of the bat from ${bat}, whistling past mid-off for four.`,
        `Slapped away! ${bowl} offers a hint of width and ${bat} cashes in immediately.`,
        `Timed like a dream! ${bat} eases ${bowl} straight back down the ground for four.`,
      ],
      seed,
      offset
    );
  } else if (ball.extraType === 'leg-bye' || ball.extraType === 'bye') {
    const label = ball.extraType.replace('-', ' ');
    const countWord = ball.runsExtras === 1 ? `1 ${label}` : `${ball.runsExtras} ${label}s`;
    line = pickVariant(
      [
        `${countWord}. Deflects off the pad of ${batShort} and they scamper across swiftly.`,
        `${countWord}. Missed sweep from ${bat}, alert running pinches an extra.`,
        `${countWord}. ${bowl} beats the bat, but the batters spot the gap and run hard.`,
        `${countWord}. Good hustle between the wickets from ${bat} to keep things ticking.`,
        `${countWord}. Ricochets behind square and the pair sneak through quickly.`,
      ],
      seed,
      offset
    );
  } else if (ball.totalRuns === 0) {
    line = pickVariant(
      [
        `Dot ball. ${bowl} nails a crisp length and ${bat} respects it straight back to mid-on.`,
        `No run. Tight line around off stump from ${bowl}, ${bat} defends with soft hands.`,
        `Swish and a miss! Good zip from ${bowl} beats the outside edge of ${bat}.`,
        `Fired straight at the fielder at cover, ${bat} cannot pierce the ring off ${bowl}.`,
        `Clever pace-off delivery from ${bowl}, ${bat} checks the shot and settles for zero.`,
        `Solid block. ${bat} watches it closely onto the bat and drops it at the feet.`,
        `Zero on that one. ${bowl} cramps ${bat} for room and squeezes the scoring rate.`,
        `Punched firmly toward point, sharp diving stop denies ${bat} any run.`,
        `Good bounce from ${bowl}, ${bat} rides it down safely into the off side.`,
      ],
      seed,
      offset
    );
  } else if (ball.runsBatter === 1) {
    line = pickVariant(
      [
        `1 run. ${bat} nudges ${bowl} into mid-wicket and rotates the strike cleanly.`,
        `Single taken. Soft tap toward cover from ${bat} and they stroll through effortlessly.`,
        `Quick one! ${bat} drops ${bowl} right in front of square leg and sprints across.`,
        `Pushed down to long-on for a single, smart strike rotation by ${bat}.`,
        `Clipped neatly off the hip by ${bat}, easy pickup at deep fine leg for one.`,
        `Worked with the angle past point, ${bat} keeps the scoreboard humming off ${bowl}.`,
        `Inside-out dab from ${bat} toward deep extra cover, calm single to hand over strike.`,
        `Flicked through square leg, good low throw holds ${bat} to just the single.`,
        `Guided late to third man, unhurried run from ${bat} against ${bowl}.`,
        `Driven firmly along the carpet to mid-off, they cross sharply for one.`,
      ],
      seed,
      offset
    );
  } else if (ball.runsBatter === 2) {
    line = pickVariant(
      [
        `2 runs. ${bat} punches ${bowl} into the vacant deep mid-wicket pocket and hustles back for the second.`,
        `Good running! Placed cleanly behind point off ${bowl} and ${bat} turns quickly for two.`,
        `Pair of runs! ${bat} leans on the flick through square leg and calls two immediately.`,
        `Smart placement from ${bat}, bisects long-on and deep mid-wicket for a comfortable brace.`,
        `Sliced over backward point, lands safely in the outfield and ${bat} sprints back for two.`,
        `Driven firmly past extra cover off ${bowl}, great stop near the rope limits it to two.`,
        `Driven down the ground by ${bat}, long chase in the deep keeps it to a brisk couple.`,
        `Tucked fine behind square leg, athletic dive saves the boundary so ${bat} settles for two.`,
      ],
      seed,
      offset
    );
  } else {
    line = pickVariant(
      [
        `${ball.runsBatter} runs. ${bat} drives ${bowl} deep into the outfield and they push hard for all ${ball.runsBatter}.`,
        `Excellent placement! ${bat} finds the wide-open gap off ${bowl} and sprints through for ${ball.runsBatter}.`,
        `${ball.runsBatter} more on the board. Tireless running between the wickets by ${bat} keeps the pressure right on ${bowl}.`,
        `Chased all the way to the cushion! ${bat} beats the inner ring cleanly off ${bowl} to pocket ${ball.runsBatter}.`,
      ],
      seed,
      offset
    );
  }

  // Contextual broadcast overlays (short, factual, no banned punctuation)
  let suffix = '';
  if (isWinningHit && sb) {
    suffix = ` ${sb.battingTeam} finish the chase!`;
  } else if (ball.batterRunsAfter && ball.batterRunsAfter >= 50 && ball.batterRunsAfter - ball.runsBatter < 50) {
    suffix = ` That brings up a brilliant fifty for ${batShort}!`;
  } else if (ball.batterRunsAfter && ball.batterRunsAfter >= 30 && ball.batterRunsAfter - ball.runsBatter < 30 && maxOvers <= 5) {
    suffix = ` ${batShort} moves past 30!`;
  } else if (isFirstBallOfInnings && !ball.isWicket) {
    suffix = ` Away we go!`;
  } else if (isTightChase && sb && !ball.isWicket && sb.runsNeeded !== null && sb.ballsRemaining !== null) {
    suffix = ` ${sb.runsNeeded} needed from ${sb.ballsRemaining} ball${sb.ballsRemaining === 1 ? '' : 's'}.`;
  } else if (isFinalOver && !isChase && ball.runsBatter >= 4 && ball.ballInOver >= 4) {
    suffix = ` Strong finish to the innings!`;
  }

  return `${ballLabel} ${line}${suffix}`;
}

function totalRunPhrase(runs: number): string {
  return runs === 1 ? '1 run' : `${runs} runs`;
}

/**
 * Deterministic fallback Q&A answer strictly derived from MatchContext JSON.
 */
export function answerMatchQuestionDeterministically(
  question: string,
  context: MatchContext
): string {
  const q = question.toLowerCase().trim();
  const { scoreboard, battingStats, bowlingStats, fallOfWickets, overByOverRuns } = context;

  // Reject clearly out-of-scope questions (weather, biography, career, future prediction)
  const outOfScopeKeywords = [
    'weather',
    'rain',
    'forecast',
    'humidity',
    'biography',
    'born',
    'age',
    'wife',
    'salary',
    'career',
    'history',
    'who will win',
    'predict who',
    'world cup',
    'president',
    'stock',
    'recipe',
  ];
  if (outOfScopeKeywords.some((kw) => q.includes(kw))) {
    return 'The current match data does not contain that information. I can only answer questions about the live score, batting, bowling, overs, and wickets in this match.';
  }

  if (q.includes('top scorer') || q.includes('highest score') || q.includes('most runs') || q.includes('leading batter')) {
    const sorted = [...battingStats].sort((a, b) => b.runs - a.runs || a.ballsFaced - b.ballsFaced);
    const top = sorted[0];
    if (!top) return 'No batting data has been recorded yet in this innings.';
    return `${top.name} is the top scorer with ${top.runs} runs off ${top.ballsFaced} balls (${top.fours} fours, ${top.sixes} sixes, SR ${top.strikeRate}).`;
  }

  if (q.includes('best bowler') || q.includes('most wickets') || q.includes('leading bowler') || q.includes('top bowler')) {
    const sorted = [...bowlingStats].sort(
      (a, b) => b.wickets - a.wickets || a.economy - b.economy || a.runsConceded - b.runsConceded
    );
    const best = sorted[0];
    if (!best || best.legalBalls === 0) return 'No bowling figures have been recorded yet in this innings.';
    return `${best.name} is the best bowler so far with ${best.wickets}/${best.runsConceded} in ${best.overs} overs (economy ${best.economy}).`;
  }

  if (q.includes('run rate') || q.includes('crr') || q.includes('rrr') || q.includes('required')) {
    const parts = [
      `Current run rate for ${scoreboard.battingTeam} is ${scoreboard.runRate.toFixed(2)} (${scoreboard.runs}/${scoreboard.wickets} in ${scoreboard.overs} overs).`,
    ];
    if (scoreboard.target !== null && scoreboard.requiredRunRate !== null && scoreboard.runsNeeded !== null) {
      parts.push(
        `Target is ${scoreboard.target}; they need ${scoreboard.runsNeeded} runs in ${scoreboard.ballsRemaining} balls (RRR ${scoreboard.requiredRunRate.toFixed(2)}).`
      );
    }
    return parts.join(' ');
  }

  if (q.includes('score') || q.includes('total') || q.includes('target')) {
    let answer = `${scoreboard.battingTeam} are ${scoreboard.runs}/${scoreboard.wickets} after ${scoreboard.overs} overs (RR ${scoreboard.runRate.toFixed(2)}).`;
    if (scoreboard.target !== null) {
      answer += ` Chasing ${scoreboard.target} against ${scoreboard.bowlingTeam}.`;
    }
    return answer;
  }

  if (q.includes('wicket') || q.includes('fow') || q.includes('fall of')) {
    if (fallOfWickets.length === 0) {
      return `No wickets have fallen yet in innings ${scoreboard.innings}.`;
    }
    const list = fallOfWickets
      .map((f) => `${f.wicketNumber}-${f.runs} (${f.batter}, ${f.overs} ov)`)
      .join(', ');
    return `Fall of wickets (${scoreboard.battingTeam}): ${list}.`;
  }

  if (q.includes('last over') || q.includes('previous over') || q.includes('highest over') || q.includes('expensive')) {
    if (overByOverRuns.length === 0) {
      return 'No overs have been bowled yet in this innings.';
    }
    if (q.includes('highest') || q.includes('expensive') || q.includes('most')) {
      const peak = [...overByOverRuns].sort((a, b) => b.runs - a.runs)[0];
      return `Over ${peak.over} was the highest-scoring over with ${peak.runs} runs (${peak.balls.join(' ')}).`;
    }
    const last = overByOverRuns[overByOverRuns.length - 1];
    return `Over ${last.over}: ${last.runs} runs, ${last.wickets} wicket${last.wickets === 1 ? '' : 's'} (${last.balls.join(' ')}).`;
  }

  if (q.includes('crease') || q.includes('batting now') || q.includes('striker') || q.includes('bowler')) {
    const s = context.currentStriker;
    const ns = context.currentNonStriker;
    const bw = context.currentBowler;
    const lines: string[] = [];
    if (s) lines.push(`${s.name} is on strike (${s.runs}* off ${s.ballsFaced}).`);
    if (ns) lines.push(`${ns.name} is at the non-striker's end (${ns.runs}* off ${ns.ballsFaced}).`);
    if (bw) lines.push(`${bw.name} is bowling (${bw.wickets}/${bw.runsConceded} in ${bw.overs}).`);
    return lines.length > 0 ? lines.join(' ') : 'Match is between deliveries.';
  }

  return 'The current match data does not contain a specific answer to that question. Try asking about the current score, run rate, top scorer, best bowler, fall of wickets, or recent overs.';
}
