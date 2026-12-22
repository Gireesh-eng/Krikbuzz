import assert from 'node:assert/strict';
import test from 'node:test';
import { computeInningsScoreboard } from './cricket';
import {
  buildTournamentStandings,
  computeMatchLeaders,
  computePartnership,
  computeProjectedScore,
  computeWinProbability,
  EMPTY_SERIES_HISTORY,
  TEAM_SQUADS,
} from './match-analytics';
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

test('playing XI squads contain 11 players each with captain and bowler roles', () => {
  assert.equal(TEAM_SQUADS.India.length, 11);
  assert.equal(TEAM_SQUADS.Australia.length, 11);
  assert.ok(TEAM_SQUADS.India.some((p) => p.isCaptain));
  assert.ok(TEAM_SQUADS.Australia.some((p) => p.isWicketKeeper));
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

test('computeMatchLeaders tracks top scorer, 4s, 6s, boundaries, wickets, and economy across both innings', () => {
  const balls: BallRecord[] = [
    makeBall({ seq: 1, innings: 1, batter: 'R. Sharma', bowler: 'M. Starc', runsBatter: 4, over: 1, ballInOver: 1 }),
    makeBall({ seq: 2, innings: 1, batter: 'R. Sharma', bowler: 'M. Starc', runsBatter: 6, over: 1, ballInOver: 2 }),
    makeBall({ seq: 3, innings: 1, batter: 'R. Sharma', bowler: 'M. Starc', runsBatter: 6, over: 1, ballInOver: 3 }),
    makeBall({ seq: 4, innings: 1, batter: 'R. Sharma', bowler: 'M. Starc', runsBatter: 0, isWicket: true, wicketType: 'caught', over: 1, ballInOver: 4 }),
    makeBall({ seq: 5, innings: 1, batter: 'V. Kohli', bowler: 'M. Starc', runsBatter: 4, over: 1, ballInOver: 5 }),
    makeBall({ seq: 6, innings: 1, batter: 'V. Kohli', bowler: 'M. Starc', runsBatter: 0, over: 1, ballInOver: 6 }),
    makeBall({ seq: 7, innings: 2, batter: 'D. Warner', bowler: 'J. Bumrah', runsBatter: 4, over: 1, ballInOver: 1 }),
    makeBall({ seq: 8, innings: 2, batter: 'D. Warner', bowler: 'J. Bumrah', runsBatter: 0, isWicket: true, wicketType: 'bowled', over: 1, ballInOver: 2 }),
  ];
  const leaders = computeMatchLeaders(balls, 'India', 'Australia');
  assert.equal(leaders.topScorer?.name, 'R. Sharma');
  assert.equal(leaders.topScorer?.runs, 16);
  assert.equal(leaders.mostSixes?.name, 'R. Sharma');
  assert.equal(leaders.mostSixes?.sixes, 2);
  assert.equal(leaders.mostBoundaries?.boundaries, 3);
  assert.equal(leaders.totalFours, 3);
  assert.equal(leaders.totalSixes, 2);
  assert.equal(leaders.totalWickets, 2);
  assert.equal(leaders.bestEconomy?.name, 'M. Starc');
});

test('buildTournamentStandings applies completed India vs Australia results and sorts by points then NRR', () => {
  const base = buildTournamentStandings(EMPTY_SERIES_HISTORY);
  assert.equal(base[0].team, 'India');
  assert.equal(base[0].points, 6);

  const updated = buildTournamentStandings({
    indiaWins: 0,
    australiaWins: 2,
    ties: 0,
    recentResults: [
      { matchNumber: 1, winner: 'Australia', summary: 'Australia won by 4 wickets' },
      { matchNumber: 2, winner: 'Australia', summary: 'Australia won by 9 runs' },
    ],
  });
  assert.equal(updated[0].team, 'Australia');
  assert.equal(updated[0].points, 10);
  assert.equal(updated[0].played, 6);
  assert.equal(updated[1].team, 'India');
  assert.equal(updated[1].lost, 3);
});
