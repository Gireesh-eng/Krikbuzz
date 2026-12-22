import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceTournamentFixture,
  computeTournamentLeaders,
  createInitialTournament,
  getCurrentFixture,
  getTrophyCounts,
  recordFixtureResult,
  resolveMatchResultFromBalls,
  type TournamentMatchResult,
} from './tournament';
import type { BallRecord, ScoreboardSnapshot } from './types';

function makeResult(
  teamA: TournamentMatchResult['teamA'],
  teamB: TournamentMatchResult['teamB'],
  teamARuns: number,
  teamBRuns: number,
  isKnockout = false
): TournamentMatchResult {
  const winner =
    teamBRuns > teamARuns
      ? teamB
      : teamARuns > teamBRuns
      ? teamA
      : isKnockout
      ? teamA
      : 'Tie';
  return {
    teamA,
    teamB,
    winner,
    teamARuns,
    teamAWickets: 2,
    teamALegalBalls: 30,
    teamBRuns,
    teamBWickets: winner === teamB ? 3 : 6,
    teamBLegalBalls: 30,
    maxOvers: 5,
    summary: winner === 'Tie' ? 'Match tied' : `${winner} won`,
  };
}

test('full 9-match tournament runs through groups, auto-qualifies semi-finals, crowns champion, and rolls to season 2', () => {
  let state = createInitialTournament(1);
  assert.equal(state.season, 1);
  assert.equal(state.stage, 'group');
  assert.equal(state.fixtures.length, 9);

  // Play all 6 group matches
  for (let i = 0; i < 6; i++) {
    const fix = getCurrentFixture(state);
    assert.equal(fix.stage, 'group');
    assert.ok(fix.teamA && fix.teamB);
    // Give teamA bigger wins so standings order is deterministic
    const res = makeResult(fix.teamA, fix.teamB, 58 - i, 45);
    state = recordFixtureResult(state, res);
    const adv = advanceTournamentFixture(state);
    state = adv.state;
    assert.equal(adv.newSeasonStarted, false);
  }

  // After 6 group matches, Semi-Final 1 & 2 must be populated with real top-2 teams from each group
  assert.equal(state.stage, 'semis');
  const sf1 = state.fixtures.find((f) => f.id === 's1-sf1')!;
  const sf2 = state.fixtures.find((f) => f.id === 's1-sf2')!;
  assert.equal(sf1.teamA, state.groupAStandings[0].team);
  assert.equal(sf1.teamB, state.groupBStandings[1].team);
  assert.equal(sf2.teamA, state.groupBStandings[0].team);
  assert.equal(sf2.teamB, state.groupAStandings[1].team);
  assert.equal(state.groupAStandings.filter((r) => r.qualified).length, 2);
  assert.equal(state.groupBStandings.filter((r) => r.qualified).length, 2);

  // Play Semi-Final 1
  const sf1Fix = getCurrentFixture(state);
  state = recordFixtureResult(state, makeResult(sf1Fix.teamA!, sf1Fix.teamB!, 60, 52, true));
  state = advanceTournamentFixture(state).state;

  // Play Semi-Final 2
  const sf2Fix = getCurrentFixture(state);
  state = recordFixtureResult(state, makeResult(sf2Fix.teamA!, sf2Fix.teamB!, 49, 50, true));
  state = advanceTournamentFixture(state).state;

  // Final must feature both SF winners
  assert.equal(state.stage, 'final');
  const finalFix = getCurrentFixture(state);
  assert.equal(finalFix.teamA, sf1Fix.teamA);
  assert.equal(finalFix.teamB, sf2Fix.teamB);

  // Play Final
  state = recordFixtureResult(state, makeResult(finalFix.teamA!, finalFix.teamB!, 64, 58, true));
  assert.equal(state.stage, 'completed');
  assert.equal(state.champion, finalFix.teamA);
  assert.equal(state.runnerUp, finalFix.teamB);
  assert.equal(state.pastChampions.length, 1);
  assert.equal(getTrophyCounts(state.pastChampions)[finalFix.teamA!], 1);

  // Advance rolls cleanly into Season 2 preserving pastChampions
  const season2 = advanceTournamentFixture(state);
  assert.equal(season2.newSeasonStarted, true);
  assert.equal(season2.state.season, 2);
  assert.equal(season2.state.stage, 'group');
  assert.equal(season2.state.pastChampions.length, 1);
  assert.equal(season2.fixture.teamA, 'India');
  assert.equal(season2.fixture.teamB, 'Pakistan');
});

test('NRR awards full maxOvers when a team is bowled out early', () => {
  let state = createInitialTournament(1);
  // India score 50 in 5 overs, Pakistan bowled out for 25 in just 2.0 overs
  state = recordFixtureResult(state, {
    teamA: 'India',
    teamB: 'Pakistan',
    winner: 'India',
    teamARuns: 50,
    teamAWickets: 3,
    teamALegalBalls: 30,
    teamBRuns: 25,
    teamBWickets: 10,
    teamBLegalBalls: 12,
    maxOvers: 5,
    summary: 'India won by 25 runs',
  });
  const ind = state.groupAStandings.find((r) => r.team === 'India')!;
  const pak = state.groupAStandings.find((r) => r.team === 'Pakistan')!;
  // Both effectively 5 overs: (50/5 - 25/5) = +5.00 NRR for India, -5.00 for Pakistan
  assert.equal(ind.nrr, 5);
  assert.equal(pak.nrr, -5);
  assert.equal(ind.points, 2);
  assert.equal(pak.points, 0);
});

test('knockout tie resolves via Super Over so a winner advances', () => {
  const dummySb: ScoreboardSnapshot = {
    innings: 1,
    runs: 10,
    wickets: 0,
    legalBalls: 6,
    overs: '1.0',
    runRate: 10,
    target: null,
    requiredRunRate: null,
    runsNeeded: null,
    ballsRemaining: null,
    battingTeam: 'India',
    bowlingTeam: 'England',
  };
  const ball = (seq: number, innings: number, totalRuns: number): BallRecord => ({
    seq,
    matchId: 'demo',
    innings,
    over: 1,
    ballInOver: seq,
    isLegal: true,
    runsBatter: totalRuns,
    runsExtras: 0,
    extraType: null,
    totalRuns,
    isWicket: false,
    wicketType: null,
    batter: 'V. Kohli',
    bowler: 'J. Archer',
    commentary: '',
    scoreboard: dummySb,
    createdAt: new Date().toISOString(),
  });

  const knockout = resolveMatchResultFromBalls({
    balls: [ball(1, 1, 12), ball(2, 2, 12)],
    teamA: 'India',
    teamB: 'England',
    maxOvers: 5,
    isKnockout: true,
  });
  assert.equal(knockout.winner, 'India');
  assert.match(knockout.summary, /Super Over/);

  const groupTie = resolveMatchResultFromBalls({
    balls: [ball(1, 1, 12), ball(2, 2, 12)],
    teamA: 'India',
    teamB: 'England',
    maxOvers: 5,
    isKnockout: false,
  });
  assert.equal(groupTie.winner, 'Tie');
  assert.equal(groupTie.summary, 'Match tied');
});

test('season player stats accumulate across matches, avoid double-counting completed live match, and reset next season', () => {
  const dummySb: ScoreboardSnapshot = {
    innings: 1,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    runRate: 0,
    target: null,
    requiredRunRate: null,
    runsNeeded: null,
    ballsRemaining: null,
    battingTeam: 'India',
    bowlingTeam: 'Pakistan',
  };
  const makeBall = (opts: {
    seq: number;
    innings: number;
    over: number;
    batter: string;
    bowler: string;
    runsBatter: number;
    extraType?: BallRecord['extraType'];
    isWicket?: boolean;
    wicketType?: string | null;
  }): BallRecord => {
    const isLegal = opts.extraType !== 'wide' && opts.extraType !== 'no-ball';
    const runsExtras = opts.extraType ? 1 : 0;
    return {
      seq: opts.seq,
      matchId: 'demo',
      innings: opts.innings,
      over: opts.over,
      ballInOver: opts.seq,
      isLegal,
      runsBatter: opts.runsBatter,
      runsExtras,
      extraType: opts.extraType ?? null,
      totalRuns: opts.runsBatter + runsExtras,
      isWicket: opts.isWicket ?? false,
      wicketType: opts.wicketType ?? null,
      batter: opts.batter,
      bowler: opts.bowler,
      commentary: '',
      scoreboard: dummySb,
      createdAt: new Date().toISOString(),
    };
  };

  let state = createInitialTournament(1);

  // Match 1: India vs Pakistan
  const match1Balls: BallRecord[] = [
    makeBall({ seq: 1, innings: 1, over: 1, batter: 'V. Kohli', bowler: 'S. Afridi', runsBatter: 6 }),
    makeBall({ seq: 2, innings: 1, over: 1, batter: 'V. Kohli', bowler: 'S. Afridi', runsBatter: 4 }),
    makeBall({ seq: 3, innings: 1, over: 1, batter: 'V. Kohli', bowler: 'S. Afridi', runsBatter: 4 }),
    makeBall({ seq: 4, innings: 1, over: 1, batter: 'V. Kohli', bowler: 'S. Afridi', runsBatter: 0, isWicket: true, wicketType: 'caught' }),
    makeBall({ seq: 5, innings: 1, over: 1, batter: 'S. Yadav', bowler: 'S. Afridi', runsBatter: 2 }),
    makeBall({ seq: 6, innings: 1, over: 1, batter: 'S. Yadav', bowler: 'S. Afridi', runsBatter: 0, isWicket: true, wicketType: 'run out' }),
    makeBall({ seq: 7, innings: 2, over: 1, batter: 'B. Azam', bowler: 'J. Bumrah', runsBatter: 4 }),
    makeBall({ seq: 8, innings: 2, over: 1, batter: 'B. Azam', bowler: 'J. Bumrah', runsBatter: 0, isWicket: true, wicketType: 'bowled' }),
  ];

  // Live merge before Match 1 completes
  const liveDuringM1 = computeTournamentLeaders({
    tournament: state,
    liveBalls: match1Balls,
    liveTeamA: 'India',
    liveTeamB: 'Pakistan',
    scope: 'season',
  });
  assert.equal(liveDuringM1.matchesCount, 1);
  assert.equal(liveDuringM1.orangeCap?.name, 'V. Kohli');
  assert.equal(liveDuringM1.orangeCap?.runs, 14);
  // Both took 1 wicket; J. Bumrah leads Purple Cap on better economy (12.00 vs 16.00)
  assert.equal(liveDuringM1.purpleCap?.name, 'J. Bumrah');
  assert.equal(liveDuringM1.purpleCap?.wickets, 1);
  // Run out must NOT count as bowler wicket for S. Afridi
  const afridi = liveDuringM1.bowlers.find((b) => b.name === 'S. Afridi')!;
  assert.equal(afridi.wickets, 1);
  assert.equal(afridi.runsConceded, 16);

  // Record Match 1 result with match1Balls
  const m1Result = resolveMatchResultFromBalls({
    balls: match1Balls,
    teamA: 'India',
    teamB: 'Pakistan',
    maxOvers: 5,
    isKnockout: false,
  });
  state = recordFixtureResult(state, m1Result, match1Balls);

  // Re-computing immediately after completion while liveBalls still hold Match 1 must NOT double-count
  const rightAfterM1 = computeTournamentLeaders({
    tournament: state,
    liveBalls: match1Balls,
    liveTeamA: 'India',
    liveTeamB: 'Pakistan',
    scope: 'season',
  });
  assert.equal(rightAfterM1.matchesCount, 1);
  assert.equal(rightAfterM1.orangeCap?.runs, 14);
  assert.equal(rightAfterM1.orangeCap?.matches, 1);
  assert.equal(rightAfterM1.purpleCap?.wickets, 1);

  // Advance to Match 2 (England vs South Africa)
  state = advanceTournamentFixture(state).state;
  const match2Balls: BallRecord[] = [
    makeBall({ seq: 1, innings: 1, over: 1, batter: 'J. Buttler', bowler: 'K. Rabada', runsBatter: 6 }),
    makeBall({ seq: 2, innings: 1, over: 1, batter: 'J. Buttler', bowler: 'K. Rabada', runsBatter: 6 }),
    makeBall({ seq: 3, innings: 1, over: 1, batter: 'J. Buttler', bowler: 'K. Rabada', runsBatter: 6 }),
    makeBall({ seq: 4, innings: 1, over: 1, batter: 'J. Buttler', bowler: 'K. Rabada', runsBatter: 0, extraType: 'bye' }),
    makeBall({ seq: 5, innings: 1, over: 1, batter: 'J. Buttler', bowler: 'K. Rabada', runsBatter: 0, isWicket: false }),
    makeBall({ seq: 6, innings: 1, over: 1, batter: 'J. Buttler', bowler: 'K. Rabada', runsBatter: 0, isWicket: false }),
  ];

  // Season scope merges Match 1 (persisted) + Match 2 (live)
  const seasonDuringM2 = computeTournamentLeaders({
    tournament: state,
    liveBalls: match2Balls,
    liveTeamA: 'England',
    liveTeamB: 'South Africa',
    scope: 'season',
  });
  assert.equal(seasonDuringM2.matchesCount, 2);
  assert.equal(seasonDuringM2.orangeCap?.name, 'J. Buttler');
  assert.equal(seasonDuringM2.orangeCap?.runs, 18);
  assert.equal(seasonDuringM2.orangeCap?.hsLabel, '18*');
  assert.equal(seasonDuringM2.mostFours?.name, 'V. Kohli');
  assert.equal(seasonDuringM2.mostFours?.fours, 2);
  assert.equal(seasonDuringM2.mostSixes?.name, 'J. Buttler');
  assert.equal(seasonDuringM2.mostSixes?.sixes, 3);
  // Byes must NOT be charged to bowler runsConceded
  const rabada = seasonDuringM2.bowlers.find((b) => b.name === 'K. Rabada')!;
  assert.equal(rabada.runsConceded, 18);
  assert.equal(rabada.legalBalls, 6);

  // Match scope only shows Match 2 players
  const matchOnly = computeTournamentLeaders({
    tournament: state,
    liveBalls: match2Balls,
    liveTeamA: 'England',
    liveTeamB: 'South Africa',
    scope: 'match',
  });
  assert.equal(matchOnly.matchesCount, 1);
  assert.equal(matchOnly.batters.length, 1);
  assert.equal(matchOnly.batters[0].name, 'J. Buttler');

  // Legacy tournament row without playerStats must work seamlessly
  const legacyState = { ...state, playerStats: undefined };
  const legacySummary = computeTournamentLeaders({
    tournament: legacyState,
    liveBalls: match2Balls,
    liveTeamA: 'England',
    liveTeamB: 'South Africa',
    scope: 'season',
  });
  assert.equal(legacySummary.orangeCap?.name, 'J. Buttler');

  // Fresh Season 2 resets playerStats cleanly
  const season2 = createInitialTournament(2, state.pastChampions);
  assert.deepEqual(season2.playerStats, { batters: {}, bowlers: {} });
});
