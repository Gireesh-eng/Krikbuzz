import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMatchContext } from './cricket';
import {
  advanceTournamentFixture,
  createInitialTournament,
  recordFixtureResult,
  resolveMatchResultFromBalls,
  type ChampionRecord,
} from './tournament';
import {
  answerQuestionDeterministically,
  buildCompactTournamentContext,
  isGenericDeterministicAnswer,
  isStrictAmbiguousQuestion,
} from './tournament-qa';
import type { BallRecord, ScoreboardSnapshot } from './types';

function makeBall(seq: number, innings: number, batter: string, bowler: string, runs: number, isWicket = false): BallRecord {
  const sb: ScoreboardSnapshot = {
    innings,
    runs,
    wickets: isWicket ? 1 : 0,
    legalBalls: seq,
    overs: `0.${seq}`,
    runRate: 6,
    target: null,
    requiredRunRate: null,
    runsNeeded: null,
    ballsRemaining: null,
    battingTeam: innings === 1 ? 'India' : 'Pakistan',
    bowlingTeam: innings === 1 ? 'Pakistan' : 'India',
  };
  return {
    seq,
    matchId: 'demo',
    innings,
    over: 1,
    ballInOver: seq,
    isLegal: true,
    runsBatter: runs,
    runsExtras: 0,
    extraType: null,
    totalRuns: runs,
    isWicket,
    wicketType: isWicket ? 'bowled' : null,
    batter,
    bowler,
    commentary: '',
    scoreboard: sb,
    createdAt: new Date().toISOString(),
  };
}

function buildSeededSeasonWithArchivedAwards() {
  let t = createInitialTournament(1);
  const sampleBalls = [
    makeBall(1, 1, 'V. Kohli', 'S. Afridi', 6),
    makeBall(2, 1, 'V. Kohli', 'S. Afridi', 4),
    makeBall(3, 1, 'V. Kohli', 'S. Afridi', 0, true),
    makeBall(4, 2, 'B. Azam', 'J. Bumrah', 4),
    makeBall(5, 2, 'B. Azam', 'J. Bumrah', 0, true),
  ];

  for (let i = 0; i < 9; i++) {
    const fix = t.fixtures.find((f) => f.id === t.currentFixtureId)!;
    const isKo = fix.stage !== 'group';
    const res = resolveMatchResultFromBalls({
      balls: sampleBalls,
      teamA: fix.teamA!,
      teamB: fix.teamB!,
      maxOvers: 5,
      isKnockout: isKo,
    });
    t = recordFixtureResult(t, res, i === 8 ? sampleBalls : []);
    if (i < 8) t = advanceTournamentFixture(t).state;
  }
  return { season1Completed: t, sampleBalls };
}

test('recordFixtureResult archives Orange Cap, Purple Cap, and major events on Final completion', () => {
  const { season1Completed, sampleBalls } = buildSeededSeasonWithArchivedAwards();
  assert.equal(season1Completed.pastChampions.length, 1);
  const s1 = season1Completed.pastChampions[0];
  assert.equal(s1.season, 1);
  assert.equal(s1.orangeCap?.name, 'V. Kohli');
  assert.equal(s1.orangeCap?.runs, 10);
  assert.equal(s1.purpleCap?.wickets, 1);
  assert.ok(s1.finalScorecard);
  assert.equal(s1.semiFinals?.length, 2);
  assert.equal(s1.matchResults?.length, 9);
  assert.equal(s1.finalStandings?.groupA.length, 3);
  assert.equal(s1.finalStandings?.groupB.length, 3);
  assert.equal(s1.records?.mostSixes?.name, 'V. Kohli');
  assert.equal(s1.records?.mostFours?.name, 'V. Kohli');
  assert.equal(s1.records?.highestScore?.name, 'V. Kohli');
  assert.ok(s1.records?.highestTeamTotal);

  const season2 = advanceTournamentFixture(season1Completed).state;
  const ctx = buildMatchContext({
    matchId: 'demo',
    title: 'Group A Match 1: India vs Pakistan',
    teamA: 'India',
    teamB: 'Pakistan',
    status: 'live',
    currentInnings: 1,
    maxOvers: 5,
    balls: sampleBalls.slice(0, 2),
  });
  const semisAns = answerQuestionDeterministically({ question: 'who played in season 1 semi finals?', context: ctx, tournament: season2 });
  assert.match(semisAns.answer, /Season 1 semi-finals:/);
  const sixesAns = answerQuestionDeterministically({ question: 'who hit the most sixes in season 1?', context: ctx, tournament: season2 });
  assert.match(sixesAns.answer, /V\. Kohli/);
  const finalAns = answerQuestionDeterministically({ question: 'what was the final score of season 1?', context: ctx, tournament: season2 });
  assert.match(finalAns.answer, /Season 1 Final at/);
  const standAns = answerQuestionDeterministically({ question: 'season 1 standings', context: ctx, tournament: season2 });
  assert.match(standAns.answer, /Group A:/);
  assert.match(standAns.answer, /Group B:/);

  // Exact query from screenshot ("hey who scored highest runs in season1")
  const highestRunsAns = answerQuestionDeterministically({
    question: 'hey who scored highest runs in season1',
    context: ctx,
    tournament: season2,
  });
  assert.equal(highestRunsAns.scope, 'tournament');
  assert.match(highestRunsAns.answer, /V\. Kohli/);
  assert.match(highestRunsAns.answer, /10 runs/);

  const tookMostWkts = answerQuestionDeterministically({
    question: 'who took most wickets in season1',
    context: ctx,
    tournament: season2,
  });
  assert.equal(tookMostWkts.scope, 'tournament');
  assert.match(tookMostWkts.answer, /wickets?|wicket/);

  // Must NOT blindly answer "who won" when user asks something unrecognized about Season 1
  const unknownS1 = answerQuestionDeterministically({
    question: 'how many catches were dropped in season 1',
    context: ctx,
    tournament: season2,
  });
  assert.equal(unknownS1.scope, 'clarify');
  assert.ok(Array.isArray(unknownS1.clarifyingOptions) && unknownS1.clarifyingOptions.length >= 2);
});

test('tournament Q&A answers all past champions, specific season winner, and season top scorer', () => {
  const { season1Completed, sampleBalls } = buildSeededSeasonWithArchivedAwards();
  const season2 = advanceTournamentFixture(season1Completed).state;
  const ctx = buildMatchContext({
    matchId: 'demo',
    title: 'Group A Match 1: India vs Pakistan',
    teamA: 'India',
    teamB: 'Pakistan',
    status: 'live',
    currentInnings: 1,
    maxOvers: 5,
    balls: sampleBalls.slice(0, 2),
  });

  const allChamps = answerQuestionDeterministically({
    question: 'List all past champions',
    context: ctx,
    tournament: season2,
    liveBalls: sampleBalls.slice(0, 2),
  });
  assert.equal(allChamps.scope, 'tournament');
  assert.match(allChamps.answer, /Season 1:/);

  const s1Scorer = answerQuestionDeterministically({
    question: 'Who was the top scorer in Season 1?',
    context: ctx,
    tournament: season2,
    liveBalls: sampleBalls.slice(0, 2),
  });
  assert.equal(s1Scorer.scope, 'tournament');
  assert.match(s1Scorer.answer, /V\. Kohli/);
  assert.match(s1Scorer.answer, /10 runs/);

  const compact = buildCompactTournamentContext({
    tournament: season2,
    liveBalls: sampleBalls.slice(0, 2),
    liveTeamA: 'India',
    liveTeamB: 'Pakistan',
  });
  assert.equal(compact.currentSeasonLeaders.orangeCap?.name, 'V. Kohli');
});

test('tournament Q&A honestly flags missing player stats for legacy seasons', () => {
  let legacy = createInitialTournament(2, [
    {
      season: 1,
      champion: 'India',
      runnerUp: 'Australia',
      summary: 'India won by 8 runs',
      completedAt: new Date().toISOString(),
    },
  ]);
  const ctx = buildMatchContext({
    matchId: 'demo',
    title: 'Group A Match 1: India vs Pakistan',
    teamA: 'India',
    teamB: 'Pakistan',
    status: 'live',
    currentInnings: 1,
    maxOvers: 5,
    balls: [],
  });
  const res = answerQuestionDeterministically({
    question: 'Who was the top scorer in Season 1?',
    context: ctx,
    tournament: legacy,
    liveBalls: [],
  });
  assert.match(res.answer, /not archived/i);
  assert.match(res.answer, /India/);
});

test('ambiguous questions return clarifying question with clickable options', () => {
  const { season1Completed, sampleBalls } = buildSeededSeasonWithArchivedAwards();
  const season2 = advanceTournamentFixture(season1Completed).state;
  const ctx = buildMatchContext({
    matchId: 'demo',
    title: 'Group A Match 1: India vs Pakistan',
    teamA: 'India',
    teamB: 'Pakistan',
    status: 'live',
    currentInnings: 1,
    maxOvers: 5,
    balls: sampleBalls.slice(0, 2),
  });

  const q1 = answerQuestionDeterministically({
    question: 'Who is the top scorer?',
    context: ctx,
    tournament: season2,
    liveBalls: sampleBalls.slice(0, 2),
  });
  assert.equal(q1.scope, 'clarify');
  assert.ok(Array.isArray(q1.clarifyingOptions) && q1.clarifyingOptions.length >= 2);

  const q2 = answerQuestionDeterministically({
    question: 'Who won?',
    context: ctx,
    tournament: season2,
    liveBalls: sampleBalls.slice(0, 2),
  });
  assert.equal(q2.scope, 'clarify');
  assert.ok(q2.clarifyingOptions?.some((o) => /Season 1/.test(o)));
});

test('team-filtered tournament history answers which season a team won, titles count, runner-ups, and relative seasons', () => {
  const history: ChampionRecord[] = [
    { season: 9, champion: 'Pakistan', runnerUp: 'Australia', summary: 'Pakistan won by 5 runs', completedAt: new Date().toISOString() },
    { season: 8, champion: 'New Zealand', runnerUp: 'South Africa', summary: 'New Zealand won by 3 wickets', completedAt: new Date().toISOString() },
    { season: 7, champion: 'India', runnerUp: 'South Africa', summary: 'India won by 9 runs', completedAt: new Date().toISOString() },
    { season: 6, champion: 'New Zealand', runnerUp: 'England', summary: 'New Zealand won by 6 runs', completedAt: new Date().toISOString() },
    { season: 5, champion: 'England', runnerUp: 'Australia', summary: 'England won by 2 wickets', completedAt: new Date().toISOString() },
    { season: 4, champion: 'Australia', runnerUp: 'South Africa', summary: 'Australia won by 4 runs', completedAt: new Date().toISOString() },
    { season: 3, champion: 'England', runnerUp: 'New Zealand', summary: 'England won by 7 runs', completedAt: new Date().toISOString() },
    { season: 2, champion: 'Australia', runnerUp: 'Pakistan', summary: 'Australia won by 10 runs', completedAt: new Date().toISOString() },
    { season: 1, champion: 'New Zealand', runnerUp: 'Pakistan', summary: 'New Zealand won by 1 wicket', completedAt: new Date().toISOString() },
  ];
  const t = createInitialTournament(10, history);
  const ctx = buildMatchContext({
    matchId: 'demo',
    title: 'Group A Match 1: India vs Pakistan',
    teamA: 'India',
    teamB: 'Pakistan',
    status: 'live',
    currentInnings: 1,
    maxOvers: 5,
    balls: [],
  });

  // Exact user query from screenshot
  const indiaWon = answerQuestionDeterministically({
    question: 'which season india won',
    context: ctx,
    tournament: t,
  });
  assert.equal(indiaWon.scope, 'tournament');
  assert.match(indiaWon.answer, /India has won 1 title/);
  assert.match(indiaWon.answer, /Season 7/);
  assert.match(indiaWon.answer, /South Africa/);
  assert.doesNotMatch(indiaWon.answer, /[#·—–]/);

  // Multiple titles
  const nzWon = answerQuestionDeterministically({
    question: 'how many times did new zealand win',
    context: ctx,
    tournament: t,
  });
  assert.equal(nzWon.scope, 'tournament');
  assert.match(nzWon.answer, /New Zealand has won 3 titles/);
  assert.match(nzWon.answer, /Season 1 \(beat Pakistan\), Season 6 \(beat England\), and Season 8 \(beat South Africa\)/);
  assert.match(nzWon.answer, /Runner-up in Season 3/);

  // Zero titles + runner-up mentions
  const saWon = answerQuestionDeterministically({
    question: 'when did south africa win',
    context: ctx,
    tournament: t,
  });
  assert.equal(saWon.scope, 'tournament');
  assert.match(saWon.answer, /has not won a finished season yet/i);
  assert.match(saWon.answer, /Season 4/);
  assert.match(saWon.answer, /Season 7/);
  assert.match(saWon.answer, /Season 8/);

  // Runner-up / who beat team in final
  const ausLost = answerQuestionDeterministically({
    question: 'which season did australia lose the final',
    context: ctx,
    tournament: t,
  });
  assert.equal(ausLost.scope, 'tournament');
  assert.match(ausLost.answer, /Season 5/);
  assert.match(ausLost.answer, /Season 9/);

  // Relative season ("last season")
  const lastSeason = answerQuestionDeterministically({
    question: 'who won last season',
    context: ctx,
    tournament: t,
  });
  assert.equal(lastSeason.scope, 'tournament');
  assert.match(lastSeason.answer, /Season 9 was won by Pakistan/);

  // Yes/No specific season
  const didIndiaS7 = answerQuestionDeterministically({
    question: 'did india win season 7?',
    context: ctx,
    tournament: t,
  });
  assert.match(didIndiaS7.answer, /^Yes, India won Season 7/);

  const didIndiaS8 = answerQuestionDeterministically({
    question: 'did ind win s8?',
    context: ctx,
    tournament: t,
  });
  assert.match(didIndiaS8.answer, /^No, India did not win Season 8/);

  // Teams that never won
  const neverWon = answerQuestionDeterministically({
    question: 'which team has never won a title',
    context: ctx,
    tournament: t,
  });
  assert.match(neverWon.answer, /South Africa/);

  // External out-of-scope question must still be refused honestly
  const wc = answerQuestionDeterministically({
    question: 'who won the 2011 world cup?',
    context: ctx,
    tournament: t,
  });
  assert.match(wc.answer, /do not have external/i);
});

test('fuzzy team matching handles typos and missing spaces including "which seasons newzeland won"', () => {
  const history: ChampionRecord[] = [
    { season: 9, champion: 'Pakistan', runnerUp: 'Australia', summary: 'Pakistan won by 6 runs', completedAt: new Date().toISOString() },
    { season: 8, champion: 'New Zealand', runnerUp: 'South Africa', summary: 'New Zealand won by 3 wickets', completedAt: new Date().toISOString() },
    { season: 7, champion: 'India', runnerUp: 'South Africa', summary: 'India won by 9 runs', completedAt: new Date().toISOString() },
    { season: 6, champion: 'New Zealand', runnerUp: 'England', summary: 'New Zealand won by 6 runs', completedAt: new Date().toISOString() },
    { season: 5, champion: 'England', runnerUp: 'Australia', summary: 'England won by 2 wickets', completedAt: new Date().toISOString() },
    { season: 4, champion: 'Australia', runnerUp: 'South Africa', summary: 'Australia won by 4 runs', completedAt: new Date().toISOString() },
    { season: 3, champion: 'England', runnerUp: 'New Zealand', summary: 'England won by 7 runs', completedAt: new Date().toISOString() },
    { season: 2, champion: 'Australia', runnerUp: 'Pakistan', summary: 'Australia won by 10 runs', completedAt: new Date().toISOString() },
    { season: 1, champion: 'New Zealand', runnerUp: 'Pakistan', summary: 'New Zealand won by 1 wicket', completedAt: new Date().toISOString() },
  ];
  const t = createInitialTournament(10, history);
  const ctx = buildMatchContext({
    matchId: 'demo',
    title: 'Group A Match 1: Australia vs Pakistan',
    teamA: 'Australia',
    teamB: 'Pakistan',
    status: 'live',
    currentInnings: 1,
    maxOvers: 5,
    balls: [],
  });

  // Exact typo from user screenshot
  const nz = answerQuestionDeterministically({
    question: 'which seasons newzeland won',
    context: ctx,
    tournament: t,
  });
  assert.equal(nz.scope, 'tournament');
  assert.match(nz.answer, /New Zealand has won 3 titles/);
  assert.match(nz.answer, /Season 1/);
  assert.match(nz.answer, /Season 6/);
  assert.match(nz.answer, /Season 8/);

  // Other common typos / missing spaces
  const sa = answerQuestionDeterministically({
    question: 'when did southafrica win',
    context: ctx,
    tournament: t,
  });
  assert.match(sa.answer, /South Africa has not won/);

  const aus = answerQuestionDeterministically({
    question: 'which season austraila won',
    context: ctx,
    tournament: t,
  });
  assert.match(aus.answer, /Australia has won 2 titles/);

  const pak = answerQuestionDeterministically({
    question: 'which season paksitan won',
    context: ctx,
    tournament: t,
  });
  assert.match(pak.answer, /Pakistan has won 1 title/);
  assert.match(pak.answer, /Season 9/);

  // Strict ambiguity helper only flags genuinely short ambiguous queries
  assert.equal(isStrictAmbiguousQuestion('Who is the top scorer?'), true);
  assert.equal(isStrictAmbiguousQuestion('Who won?'), true);
  assert.equal(isStrictAmbiguousQuestion('which seasons newzeland won'), false);
  assert.equal(isStrictAmbiguousQuestion('who is the captain of India?'), false);

  // Structured response payloads & instant fast-path helper
  const allChampsStructured = answerQuestionDeterministically({
    question: 'List all past champions',
    context: ctx,
    tournament: t,
  });
  assert.equal(allChampsStructured.source, 'instant');
  assert.equal(isGenericDeterministicAnswer(allChampsStructured), false);
  assert.ok(allChampsStructured.structured?.headline);
  assert.ok((allChampsStructured.structured?.stats?.length ?? 0) >= 5);
  assert.ok(
    allChampsStructured.structured?.stats?.some(
      (s) => s.label === 'New Zealand' && s.value === '3 titles'
    )
  );
  const champsTable = allChampsStructured.structured?.sections?.[0];
  assert.equal(champsTable?.type, 'table');
  if (champsTable?.type === 'table') {
    assert.equal(champsTable.rows.length, 9);
    assert.equal(champsTable.initialRows, 8);
  }

  const nzStructured = answerQuestionDeterministically({
    question: 'which seasons newzeland won',
    context: ctx,
    tournament: t,
  });
  assert.equal(nzStructured.source, 'instant');
  assert.ok((nzStructured.structured?.stats?.length ?? 0) >= 3);
  assert.equal(nzStructured.structured?.sections?.[0]?.type, 'table');

  const pointsStructured = answerQuestionDeterministically({
    question: 'Show current points table',
    context: ctx,
    tournament: t,
  });
  assert.equal(pointsStructured.source, 'instant');
  assert.equal(pointsStructured.structured?.sections?.length, 2);

  const genericRes = answerQuestionDeterministically({
    question: 'tell me something completely unrelated about zebras',
    context: ctx,
    tournament: t,
  });
  assert.equal(isGenericDeterministicAnswer(genericRes), true);
  assert.equal(genericRes.source, undefined);

  // Natural conversational banter & small talk respond warmly with live context (never robotic refusal)
  const banterRes = answerQuestionDeterministically({
    question: 'hey how are u doin man',
    context: ctx,
    tournament: t,
  });
  assert.equal(banterRes.source, 'instant');
  assert.equal(isGenericDeterministicAnswer(banterRes), false);
  assert.match(banterRes.answer, /Doing great/i);
  assert.ok((banterRes.clarifyingOptions?.length ?? 0) >= 3);

  const thanksBroRes = answerQuestionDeterministically({
    question: 'thanks bro!',
    context: ctx,
    tournament: t,
  });
  assert.equal(isGenericDeterministicAnswer(thanksBroRes), false);
  assert.match(thanksBroRes.answer, /Glad to help/i);

  const whoWinsRes = answerQuestionDeterministically({
    question: 'who will win?',
    context: ctx,
    tournament: t,
  });
  assert.equal(isGenericDeterministicAnswer(whoWinsRes), false);
  assert.match(whoWinsRes.answer, /No crystal ball/i);

  const nonGreetingQuestion = answerQuestionDeterministically({
    question: 'hey what is the capital of France',
    context: ctx,
    tournament: t,
  });
  assert.equal(isGenericDeterministicAnswer(nonGreetingQuestion), true);
  assert.equal(nonGreetingQuestion.source, undefined);

  // Lively conversational greetings & help respond warmly with live context and interactive chips
  const hiRes = answerQuestionDeterministically({
    question: 'hi',
    context: ctx,
    tournament: t,
  });
  assert.equal(hiRes.source, 'instant');
  assert.equal(isGenericDeterministicAnswer(hiRes), false);
  assert.match(hiRes.answer, /Hey!.*Krikbuzz Live/i);
  assert.ok(hiRes.structured?.headline);
  assert.ok((hiRes.clarifyingOptions?.length ?? 0) >= 3);

  const helpRes = answerQuestionDeterministically({
    question: 'what can you do?',
    context: ctx,
    tournament: t,
  });
  assert.equal(helpRes.source, 'instant');
  assert.ok(helpRes.structured?.sections?.[0]?.type === 'bullets');

  const helpSlangRes = answerQuestionDeterministically({
    question: 'what can u do',
    context: ctx,
    tournament: t,
  });
  assert.equal(helpSlangRes.source, 'instant');
  assert.equal(isGenericDeterministicAnswer(helpSlangRes), false);
  assert.ok(helpSlangRes.structured?.sections?.[0]?.type === 'bullets');
});

test('run out dismissal omits bowler credit ("run out" instead of "run out b Bowler")', () => {
  const runOutBall: BallRecord = {
    ...makeBall(1, 1, 'V. Kohli', 'P. Cummins', 0, true),
    wicketType: 'run out',
  };
  const ctx = buildMatchContext({
    matchId: 'demo',
    title: 'Final: India vs Australia',
    teamA: 'India',
    teamB: 'Australia',
    status: 'live',
    currentInnings: 1,
    maxOvers: 5,
    balls: [runOutBall],
  });
  const kohli = ctx.battingStats.find((b) => b.name === 'V. Kohli');
  assert.equal(kohli?.dismissal, 'run out');
});


