import test from 'node:test';
import assert from 'node:assert/strict';
import {
  answerMatchQuestionDeterministically,
  bucketForRuns,
  buildDeterministicCommentary,
  buildMatchContext,
  calculateRunRate,
  computeInningsScoreboard,
  formatBallBadge,
  formatOvers,
  getNextOpenOver,
  isPredictionLocked,
  mergeReplayAndLive,
  scorePrediction,
} from './cricket';
import type { BallRecord } from './types';

function makeBall(overrides: Partial<BallRecord> & { seq: number; over: number; ballInOver: number }): BallRecord {
  const isLegal = overrides.isLegal ?? true;
  const runsBatter = overrides.runsBatter ?? 1;
  const runsExtras = overrides.runsExtras ?? 0;
  const totalRuns = overrides.totalRuns ?? runsBatter + runsExtras;
  return {
    seq: overrides.seq,
    matchId: 'demo',
    innings: overrides.innings ?? 1,
    over: overrides.over,
    ballInOver: overrides.ballInOver,
    isLegal,
    runsBatter,
    runsExtras,
    extraType: overrides.extraType ?? null,
    totalRuns,
    isWicket: overrides.isWicket ?? false,
    wicketType: overrides.wicketType ?? null,
    batter: overrides.batter ?? 'V. Kohli',
    bowler: overrides.bowler ?? 'P. Cummins',
    commentary: overrides.commentary ?? '',
    scoreboard: overrides.scoreboard ?? {
      innings: 1,
      runs: totalRuns,
      wickets: 0,
      legalBalls: isLegal ? 1 : 0,
      overs: isLegal ? '0.1' : '0.0',
      runRate: 6,
      target: null,
      requiredRunRate: null,
      runsNeeded: null,
      ballsRemaining: 30,
      battingTeam: 'India',
      bowlingTeam: 'Australia',
    },
    createdAt: new Date().toISOString(),
  };
}

test('formatOvers converts legal ball counts accurately', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(1), '0.1');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(27), '4.3');
  assert.equal(formatOvers(30), '5.0');
});

test('calculateRunRate excludes illegal balls and rounds to 2 decimals', () => {
  assert.equal(calculateRunRate(10, 0), 0);
  assert.equal(calculateRunRate(12, 6), 12);
  assert.equal(calculateRunRate(64, 44), 8.73);
});

test('wides and no-balls add extras without incrementing legalBalls or overs', () => {
  const inningsBalls = [
    makeBall({ seq: 1, over: 1, ballInOver: 1, runsBatter: 4 }),
    makeBall({ seq: 2, over: 1, ballInOver: 2, isLegal: false, runsBatter: 0, runsExtras: 1, extraType: 'wide' }),
    makeBall({ seq: 3, over: 1, ballInOver: 2, isLegal: false, runsBatter: 2, runsExtras: 1, extraType: 'no-ball' }),
    makeBall({ seq: 4, over: 1, ballInOver: 2, runsBatter: 0, isWicket: true, wicketType: 'bowled' }),
  ];
  const board = computeInningsScoreboard({
    inningsBalls,
    innings: 1,
    maxOvers: 5,
    teamA: 'India',
    teamB: 'Australia',
    target: null,
  });
  assert.equal(board.runs, 8);
  assert.equal(board.wickets, 1);
  assert.equal(board.legalBalls, 2);
  assert.equal(board.overs, '0.2');
  assert.equal(board.runRate, 24);
});

test('formatBallBadge renders standard compact cricket tokens', () => {
  assert.equal(formatBallBadge({ runsBatter: 0, runsExtras: 0, extraType: null, isWicket: true, totalRuns: 0 }), 'W');
  assert.equal(formatBallBadge({ runsBatter: 0, runsExtras: 1, extraType: 'wide', isWicket: false, totalRuns: 1 }), 'wd');
  assert.equal(formatBallBadge({ runsBatter: 2, runsExtras: 1, extraType: 'no-ball', isWicket: false, totalRuns: 3 }), '3nb');
  assert.equal(formatBallBadge({ runsBatter: 6, runsExtras: 0, extraType: null, isWicket: false, totalRuns: 6 }), '6');
});

test('bucketForRuns and scorePrediction award 10 exact, 3 adjacent, and 0 far points', () => {
  assert.equal(bucketForRuns(0), '0-5');
  assert.equal(bucketForRuns(5), '0-5');
  assert.equal(bucketForRuns(6), '6-10');
  assert.equal(bucketForRuns(10), '6-10');
  assert.equal(bucketForRuns(11), '11+');

  assert.equal(scorePrediction('0-5', 4).points, 10);
  assert.equal(scorePrediction('6-10', 4).points, 3);
  assert.equal(scorePrediction('11+', 4).points, 0);
  assert.equal(scorePrediction('6-10', 14).points, 3);
  assert.equal(scorePrediction('0-5', 14).points, 0);
  assert.equal(scorePrediction('11+', 14).points, 10);
});

test('isPredictionLocked locks started and past overs while leaving future overs open', () => {
  const balls = [
    makeBall({ seq: 1, innings: 1, over: 1, ballInOver: 1 }),
    makeBall({ seq: 2, innings: 1, over: 1, ballInOver: 2 }),
  ];
  assert.equal(
    isPredictionLocked({ targetInnings: 1, targetOver: 1, currentInnings: 1, maxOvers: 5, balls }).locked,
    true
  );
  assert.equal(
    isPredictionLocked({ targetInnings: 1, targetOver: 2, currentInnings: 1, maxOvers: 5, balls }).locked,
    false
  );
  assert.equal(
    isPredictionLocked({ targetInnings: 1, targetOver: 6, currentInnings: 1, maxOvers: 5, balls }).locked,
    true
  );
  assert.deepEqual(getNextOpenOver({ currentInnings: 1, maxOvers: 5, balls }), { innings: 1, over: 2 });
});

test('mergeReplayAndLive produces gapless, duplicate-free ascending sequence', () => {
  const replay = [{ seq: 2 }, { seq: 1 }, { seq: 3 }];
  const live = [{ seq: 3 }, { seq: 4 }, { seq: 2 }, { seq: 5 }];
  const merged = mergeReplayAndLive(replay, live, 0);
  assert.deepEqual(merged.events.map((e) => e.seq), [1, 2, 3, 4, 5]);
  assert.equal(merged.lastSentSeq, 5);

  const partial = mergeReplayAndLive(replay, live, 2);
  assert.deepEqual(partial.events.map((e) => e.seq), [3, 4, 5]);
  assert.equal(partial.lastSentSeq, 5);
});

test('buildMatchContext computes accurate stats and grounded fallback answers', () => {
  const balls = [
    makeBall({ seq: 1, over: 1, ballInOver: 1, batter: 'R. Sharma', bowler: 'M. Starc', runsBatter: 6 }),
    makeBall({ seq: 2, over: 1, ballInOver: 2, batter: 'R. Sharma', bowler: 'M. Starc', runsBatter: 4 }),
    makeBall({ seq: 3, over: 1, ballInOver: 3, batter: 'R. Sharma', bowler: 'M. Starc', runsBatter: 0, isWicket: true, wicketType: 'caught' }),
    makeBall({ seq: 4, over: 1, ballInOver: 4, batter: 'V. Kohli', bowler: 'M. Starc', runsBatter: 1 }),
  ];
  const ctx = buildMatchContext({
    matchId: 'demo',
    title: 'India vs Australia',
    teamA: 'India',
    teamB: 'Australia',
    status: 'live',
    currentInnings: 1,
    maxOvers: 5,
    balls,
    activeStrikerName: 'V. Kohli',
    activeNonStrikerName: 'S. Gill',
    activeBowlerName: 'M. Starc',
  });
  assert.equal(ctx.scoreboard.runs, 11);
  assert.equal(ctx.scoreboard.wickets, 1);
  assert.equal(ctx.scoreboard.overs, '0.4');
  assert.match(answerMatchQuestionDeterministically('Who is the top scorer?', ctx), /R\. Sharma.*10 runs/);
  assert.match(answerMatchQuestionDeterministically('Who is the best bowler?', ctx), /M\. Starc.*1\/11/);
  assert.match(answerMatchQuestionDeterministically('What is the weather tomorrow?', ctx), /does not contain/);
});

test('buildDeterministicCommentary varies phrasing across consecutive identical outcomes and avoids banned punctuation', () => {
  const singles = Array.from({ length: 6 }, (_, i) =>
    buildDeterministicCommentary({
      seq: i + 1,
      innings: 1,
      over: 1,
      ballInOver: i + 1,
      maxOvers: 5,
      isLegal: true,
      batter: 'V. Kohli',
      bowler: 'M. Starc',
      runsBatter: 1,
      runsExtras: 0,
      extraType: null,
      totalRuns: 1,
      isWicket: false,
      wicketType: null,
    })
  );
  // Strip over label prefix so uniqueness checks compare actual phrasing
  const singlePhrases = singles.map((line) => line.replace(/^\d+\.\d+\s+/, '').replace(/\s+Away we go!$/, ''));
  assert.equal(new Set(singlePhrases).size, 6);

  const twos = Array.from({ length: 5 }, (_, i) =>
    buildDeterministicCommentary({
      seq: 10 + i,
      innings: 1,
      over: 2,
      ballInOver: i + 1,
      maxOvers: 5,
      isLegal: true,
      batter: 'S. Gill',
      bowler: 'P. Cummins',
      runsBatter: 2,
      runsExtras: 0,
      extraType: null,
      totalRuns: 2,
      isWicket: false,
      wicketType: null,
    })
  );
  const twoPhrases = twos.map((line) => line.replace(/^\d+\.\d+\s+/, ''));
  assert.equal(new Set(twoPhrases).size, 5);

  const dots = Array.from({ length: 5 }, (_, i) =>
    buildDeterministicCommentary({
      seq: 20 + i,
      innings: 1,
      over: 3,
      ballInOver: i + 1,
      maxOvers: 5,
      isLegal: true,
      batter: 'R. Sharma',
      bowler: 'J. Hazlewood',
      runsBatter: 0,
      runsExtras: 0,
      extraType: null,
      totalRuns: 0,
      isWicket: false,
      wicketType: null,
    })
  );
  const dotPhrases = dots.map((line) => line.replace(/^\d+\.\d+\s+/, ''));
  assert.equal(new Set(dotPhrases).size, 5);

  for (const line of [...singles, ...twos, ...dots]) {
    assert.doesNotMatch(line, /[#·—–]/);
  }
});

test('buildDeterministicCommentary handles wicket types, tight chases, winning hits, milestones, and determinism', () => {
  const input = {
    seq: 42,
    innings: 2,
    over: 5,
    ballInOver: 5,
    maxOvers: 5,
    isLegal: true,
    batter: 'J. Buttler',
    bowler: 'S. Afridi',
    runsBatter: 6,
    runsExtras: 0,
    extraType: null,
    totalRuns: 6,
    isWicket: false,
    wicketType: null,
    batterRunsAfter: 32,
    scoreboard: {
      innings: 2,
      runs: 56,
      wickets: 2,
      legalBalls: 29,
      overs: '4.5',
      runRate: 11.59,
      target: 55,
      requiredRunRate: 0,
      runsNeeded: 0,
      ballsRemaining: 1,
      battingTeam: 'England',
      bowlingTeam: 'Pakistan',
    },
  };
  const a = buildDeterministicCommentary(input);
  const b = buildDeterministicCommentary(input);
  assert.equal(a, b);
  assert.match(a, /England finish the chase!/);

  const milestone = buildDeterministicCommentary({
    ...input,
    runsBatter: 4,
    totalRuns: 4,
    batterRunsAfter: 31,
    scoreboard: {
      ...input.scoreboard,
      runs: 50,
      runsNeeded: 5,
      ballsRemaining: 1,
    },
  });
  assert.match(milestone, /Buttler moves past 30!/);

  const chaseTension = buildDeterministicCommentary({
    ...input,
    runsBatter: 1,
    totalRuns: 1,
    batterRunsAfter: 18,
    scoreboard: {
      ...input.scoreboard,
      runs: 48,
      runsNeeded: 7,
      ballsRemaining: 3,
    },
  });
  assert.match(chaseTension, /7 needed from 3 balls\./);

  const chaseOver = buildDeterministicCommentary({
    ...input,
    runsBatter: 1,
    totalRuns: 1,
    batterRunsAfter: 19,
    scoreboard: {
      ...input.scoreboard,
      runs: 48,
      runsNeeded: 7,
      ballsRemaining: 0,
    },
  });
  assert.doesNotMatch(chaseOver, /needed from 0/i);

  const bowled = buildDeterministicCommentary({
    seq: 8,
    innings: 1,
    over: 2,
    ballInOver: 2,
    maxOvers: 5,
    isLegal: true,
    batter: 'B. Azam',
    bowler: 'J. Bumrah',
    runsBatter: 0,
    runsExtras: 0,
    extraType: null,
    totalRuns: 0,
    isWicket: true,
    wicketType: 'bowled',
  });
  assert.match(bowled, /stumps|bails|bowled|gate/i);

  const runOut = buildDeterministicCommentary({
    seq: 9,
    innings: 1,
    over: 2,
    ballInOver: 3,
    maxOvers: 5,
    isLegal: true,
    batter: 'M. Rizwan',
    bowler: 'J. Bumrah',
    runsBatter: 0,
    runsExtras: 0,
    extraType: null,
    totalRuns: 0,
    isWicket: true,
    wicketType: 'run out',
  });
  assert.match(runOut, /run out|hit|short|crease|dive/i);
});
