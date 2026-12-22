import assert from 'node:assert/strict';
import test from 'node:test';
import { computeInningsScoreboard } from './cricket';
import {
  computePartnership,
  computeProjectedScore,
  computeWinProbability,
} from './match-analytics';
import { ALL_TEAMS, TEAM_ROSTERS } from './teams';
import type { BallRecord } from './types';

function makeBall(overrides: Partial<BallRecord> & Pick<BallRecord, 'seq'>): BallRecord {
  const isLegal = overrides.isLegal ?? true;
  const runsBatter = overrides.runsBatter ?? 0;
  const runsExtras = overrides.runsExtras ?? 0;
  const totalRuns = overrides.totalRuns ?? runsBatter + runsExtras;
  return {
    matchId: 'demo',
    innings: 1,
    over: 1,
    ballInOver: 1,
    isLegal,
    runsBatter,
    runsExtras,
    extraType: null,
    totalRuns,
    isWicket: false,
    wicketType: null,
    batter: 'R. Sharma',
    bowler: 'M. Starc',
    commentary: '',
    scoreboard: {
      innings: 1,
      runs: totalRuns,
      wickets: 0,
      legalBalls: isLegal ? 1 : 0,
      overs: isLegal ? '0.1' : '0.0',
      runRate: 0,
      target: null,
      requiredRunRate: null,
      runsNeeded: null,
      ballsRemaining: 29,
      battingTeam: 'India',
      bowlingTeam: 'Australia',
    },
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

test('required run rate for 1 run needed off 1 ball is strictly 6.00 runs per over', () => {
  const balls = Array.from({ length: 29 }, () => ({ totalRuns: 1, isLegal: true, isWicket: false }));
  const sb = computeInningsScoreboard({
    inningsBalls: balls,
    innings: 2,
    maxOvers: 5,
    teamA: 'India',
    teamB: 'Australia',
    target: 30,
  });
  assert.equal(sb.runsNeeded, 1);
  assert.equal(sb.ballsRemaining, 1);
  assert.equal(sb.requiredRunRate, 6);
});

test('all 6 tournament rosters contain 11 players each with captain and bowlers', () => {
  assert.equal(ALL_TEAMS.length, 6);
  for (const team of ALL_TEAMS) {
    const roster = TEAM_ROSTERS[team];
    assert.equal(roster.players.length, 11);
    assert.ok(roster.players.some((p) => p.isCaptain));
    assert.ok(roster.bowlers.length >= 4);
  }
});

test('computePartnership resets after a wicket and excludes wides from balls faced', () => {
  const balls: BallRecord[] = [
    makeBall({ seq: 1, runsBatter: 4 }),
    makeBall({ seq: 2, isWicket: true, wicketType: 'bowled' }),
    makeBall({ seq: 3, isLegal: false, runsExtras: 1, extraType: 'wide', totalRuns: 1 }),
    makeBall({ seq: 4, runsBatter: 6 }),
    makeBall({ seq: 5, runsBatter: 2 }),
  ];
  const p = computePartnership(balls, 1)!;
  assert.equal(p.wicketNumber, 2);
  assert.equal(p.runs, 9);
  assert.equal(p.balls, 2);
});

test('computeProjectedScore and computeWinProbability behave accurately', () => {
  assert.equal(computeProjectedScore({ innings: 1, runs: 20, legalBalls: 12, runRate: 10 }, 5), 50);
  assert.equal(computeProjectedScore({ innings: 2, runs: 20, legalBalls: 12, runRate: 10 }, 5), null);

  const won = computeWinProbability({
    scoreboard: {
      innings: 2,
      runs: 50,
      wickets: 2,
      legalBalls: 25,
      target: 50,
      runsNeeded: 0,
      ballsRemaining: 5,
      runRate: 12,
      requiredRunRate: 0,
    },
    status: 'live',
    teamA: 'India',
    teamB: 'Australia',
  });
  assert.deepEqual(won, { teamAPct: 0, teamBPct: 100 });
});
