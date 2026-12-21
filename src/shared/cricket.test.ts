import test from 'node:test';
import assert from 'node:assert/strict';
import {
  answerMatchQuestionDeterministically,
  bucketForRuns,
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
