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
      batter.dismissal = `${ball.wicketType || 'out'} b ${ball.bowler}`;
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
 * Generates deterministic, strictly data-grounded single-line commentary for a ball.
 */
export function buildDeterministicCommentary(ball: {
  over: number;
  ballInOver: number;
  isLegal?: boolean;
  batter: string;
  bowler: string;
  runsBatter: number;
  runsExtras: number;
  extraType: ExtraType;
  totalRuns: number;
  isWicket: boolean;
  wicketType: string | null;
}): string {
  const ballLabel = formatBallOverLabel({
    over: ball.over,
    ballInOver: ball.ballInOver,
    isLegal: ball.isLegal ?? (ball.extraType !== 'wide' && ball.extraType !== 'no-ball'),
  });
  if (ball.isWicket) {
    const type = ball.wicketType || 'caught';
    return `${ballLabel} WICKET! ${ball.bowler} to ${ball.batter}, ${type.toUpperCase()}! Massive breakthrough for the bowling side.`;
  }
  if (ball.extraType === 'wide') {
    return `${ballLabel} WIDE! ${ball.bowler} sprays it down the leg side, ${ball.totalRuns} extra run${ball.totalRuns === 1 ? '' : 's'} added.`;
  }
  if (ball.extraType === 'no-ball') {
    return ball.runsBatter > 0
      ? `${ballLabel} NO BALL! ${ball.bowler} oversteps and ${ball.batter} punishes it for ${ball.runsBatter} (${ball.totalRuns} total).`
      : `${ballLabel} NO BALL! ${ball.bowler} oversteps the crease, 1 extra added.`;
  }
  if (ball.runsBatter === 6) {
    return `${ballLabel} SIX! ${ball.batter} launches ${ball.bowler} high and handsome over the ropes!`;
  }
  if (ball.runsBatter === 4) {
    return `${ballLabel} FOUR! ${ball.batter} threads the gap off ${ball.bowler} and races away to the fence.`;
  }
  if (ball.extraType === 'leg-bye' || ball.extraType === 'bye') {
    return `${ballLabel} ${ball.runsExtras} ${ball.extraType.replace('-', ' ')}, good hustle between the wickets from ${ball.batter}.`;
  }
  if (ball.totalRuns === 0) {
    return `${ballLabel} Dot ball. ${ball.bowler} hits a tight length and ${ball.batter} defends solidly.`;
  }
  if (ball.runsBatter === 1) {
    return `${ballLabel} 1 run. ${ball.batter} taps ${ball.bowler} into the gap and rotates the strike.`;
  }
  return `${ballLabel} ${ball.runsBatter} runs. ${ball.batter} works ${ball.bowler} cleanly through the outfield and runs hard.`;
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
