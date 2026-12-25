import { calculateRunRate, formatOvers } from './cricket';
import { getTeamShort, type TeamName } from './teams';
import type { BallRecord } from './types';

export type TournamentStage = 'group' | 'semis' | 'final' | 'completed';
export type TournamentGroup = 'A' | 'B';

export const GROUP_A_TEAMS: TeamName[] = ['India', 'Australia', 'Pakistan'];
export const GROUP_B_TEAMS: TeamName[] = ['England', 'South Africa', 'New Zealand'];

export interface SeasonBatterStats {
  key: string;
  name: string;
  team: string;
  matches: number;
  innings: number;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  highestScore: number;
  highestNotOut: boolean;
  fifties: number;
  outs: number;
}

export interface SeasonBowlerStats {
  key: string;
  name: string;
  team: string;
  matches: number;
  wickets: number;
  runsConceded: number;
  legalBalls: number;
  maidens: number;
  bestWickets: number;
  bestRuns: number;
}

export interface SeasonPlayerStats {
  batters: Record<string, SeasonBatterStats>;
  bowlers: Record<string, SeasonBowlerStats>;
}

export const EMPTY_SEASON_STATS: SeasonPlayerStats = {
  batters: {},
  bowlers: {},
};

export interface TournamentBatterRow extends SeasonBatterStats {
  average: number | null;
  strikeRate: number;
  boundaries: number;
  hsLabel: string;
}

export interface TournamentBowlerRow extends SeasonBowlerStats {
  overs: string;
  economy: number | null;
  bestLabel: string;
}

export interface TournamentStatsSummary {
  scope: 'season' | 'match';
  matchesCount: number;
  batters: TournamentBatterRow[];
  bowlers: TournamentBowlerRow[];
  orangeCap: TournamentBatterRow | null;
  purpleCap: TournamentBowlerRow | null;
  highestScore: TournamentBatterRow | null;
  mostSixes: TournamentBatterRow | null;
  mostFours: TournamentBatterRow | null;
  bestStrikeRate: TournamentBatterRow | null;
  bestEconomy: TournamentBowlerRow | null;
  bestFigures: TournamentBowlerRow | null;
}

export interface TournamentMatchResult {
  teamA: TeamName;
  teamB: TeamName;
  winner: TeamName | 'Tie';
  teamARuns: number;
  teamAWickets: number;
  teamALegalBalls: number;
  teamBRuns: number;
  teamBWickets: number;
  teamBLegalBalls: number;
  maxOvers: number;
  summary: string;
}

export interface TournamentFixture {
  id: string;
  order: number;
  stage: 'group' | 'semis' | 'final';
  stageLabel: string;
  group?: TournamentGroup;
  venue: string;
  teamA: TeamName | null;
  teamB: TeamName | null;
  placeholderA?: string;
  placeholderB?: string;
  status: 'completed' | 'live' | 'upcoming';
  result: TournamentMatchResult | null;
}

export interface TournamentStanding {
  team: TeamName;
  short: string;
  group: TournamentGroup;
  played: number;
  won: number;
  lost: number;
  tied: number;
  points: number;
  nrr: number;
  runsFor: number;
  oversFor: number;
  runsAgainst: number;
  oversAgainst: number;
  form: Array<'W' | 'L' | 'T'>;
  qualified: boolean;
}

export interface ArchivedBatterLeader {
  name: string;
  team: string;
  runs: number;
  matches: number;
  hsLabel: string;
  strikeRate: number;
  fours: number;
  sixes: number;
}

export interface ArchivedBowlerLeader {
  name: string;
  team: string;
  wickets: number;
  matches: number;
  bestLabel: string;
  economy: number | null;
}

export interface ArchivedFixtureResult {
  order: number;
  stage: 'group' | 'semis' | 'final';
  stageLabel: string;
  venue: string;
  teamA: TeamName;
  teamB: TeamName;
  teamAScore: string;
  teamBScore: string;
  winner: TeamName | 'Tie';
  summary: string;
}

export interface ArchivedStandingRow {
  team: TeamName;
  played: number;
  won: number;
  lost: number;
  tied: number;
  points: number;
  nrr: number;
  qualified: boolean;
}

export interface ArchivedSeasonRecords {
  highestScore: { name: string; team: string; runs: number; hsLabel: string; strikeRate: number } | null;
  mostSixes: { name: string; team: string; sixes: number; runs: number } | null;
  mostFours: { name: string; team: string; fours: number; runs: number } | null;
  mostBoundaries: { name: string; team: string; fours: number; sixes: number; boundaries: number } | null;
  bestStrikeRate: { name: string; team: string; strikeRate: number; runs: number } | null;
  bestEconomy: { name: string; team: string; economy: number; wickets: number; bestLabel: string } | null;
  bestFigures: { name: string; team: string; bestLabel: string; wickets: number; economy: number | null } | null;
  highestTeamTotal: { team: TeamName; runs: number; wickets: number; overs: string; opponent: TeamName; stageLabel: string } | null;
  lowestTeamTotal: { team: TeamName; runs: number; wickets: number; overs: string; opponent: TeamName; stageLabel: string } | null;
}

export interface ChampionRecord {
  season: number;
  champion: TeamName;
  runnerUp: TeamName;
  summary: string;
  completedAt: string;
  orangeCap?: ArchivedBatterLeader | null;
  purpleCap?: ArchivedBowlerLeader | null;
  topBatters?: ArchivedBatterLeader[];
  topBowlers?: ArchivedBowlerLeader[];
  finalScorecard?: ArchivedFixtureResult | null;
  semiFinals?: ArchivedFixtureResult[];
  matchResults?: ArchivedFixtureResult[];
  finalStandings?: {
    groupA: ArchivedStandingRow[];
    groupB: ArchivedStandingRow[];
  };
  records?: ArchivedSeasonRecords;
}

export interface TournamentState {
  id: 'champions-t20';
  name: string;
  season: number;
  stage: TournamentStage;
  currentFixtureId: string;
  groupATeams: TeamName[];
  groupBTeams: TeamName[];
  fixtures: TournamentFixture[];
  groupAStandings: TournamentStanding[];
  groupBStandings: TournamentStanding[];
  champion: TeamName | null;
  runnerUp: TeamName | null;
  pastChampions: ChampionRecord[];
  playerStats?: SeasonPlayerStats;
  updatedAt: string;
}

const SEASON_VENUES = [
  'Mumbai',
  'Melbourne',
  'London',
  'Cape Town',
  'Auckland',
  'Dubai',
  'Bengaluru',
  'Sydney',
  'Ahmedabad',
];

function effectiveOversFaced(legalBalls: number, wickets: number, maxOvers: number): number {
  if (wickets >= 10) return maxOvers;
  return Math.max(legalBalls / 6, 1 / 6);
}

export function computeGroupStandings(
  teams: TeamName[],
  fixtures: TournamentFixture[],
  group: TournamentGroup
): TournamentStanding[] {
  const map = new Map<TeamName, TournamentStanding>();
  for (const team of teams) {
    map.set(team, {
      team,
      short: getTeamShort(team),
      group,
      played: 0,
      won: 0,
      lost: 0,
      tied: 0,
      points: 0,
      nrr: 0,
      runsFor: 0,
      oversFor: 0,
      runsAgainst: 0,
      oversAgainst: 0,
      form: [],
      qualified: false,
    });
  }

  const completedGroup = fixtures
    .filter((f) => f.stage === 'group' && f.group === group && f.status === 'completed' && f.result)
    .sort((a, b) => a.order - b.order);

  for (const fix of completedGroup) {
    const res = fix.result!;
    const stA = map.get(res.teamA);
    const stB = map.get(res.teamB);
    if (!stA || !stB) continue;

    const oversA = effectiveOversFaced(res.teamALegalBalls, res.teamAWickets, res.maxOvers);
    const oversB = effectiveOversFaced(res.teamBLegalBalls, res.teamBWickets, res.maxOvers);

    stA.played += 1;
    stB.played += 1;
    stA.runsFor += res.teamARuns;
    stA.oversFor += oversA;
    stA.runsAgainst += res.teamBRuns;
    stA.oversAgainst += oversB;

    stB.runsFor += res.teamBRuns;
    stB.oversFor += oversB;
    stB.runsAgainst += res.teamARuns;
    stB.oversAgainst += oversA;

    if (res.winner === res.teamA) {
      stA.won += 1;
      stA.points += 2;
      stA.form.push('W');
      stB.lost += 1;
      stB.form.push('L');
    } else if (res.winner === res.teamB) {
      stB.won += 1;
      stB.points += 2;
      stB.form.push('W');
      stA.lost += 1;
      stA.form.push('L');
    } else {
      stA.tied += 1;
      stB.tied += 1;
      stA.points += 1;
      stB.points += 1;
      stA.form.push('T');
      stB.form.push('T');
    }
  }

  const allGroupPlayed =
    fixtures.filter((f) => f.stage === 'group' && f.group === group).every((f) => f.status === 'completed');

  const rows = [...map.values()].map((r) => {
    const forRate = r.oversFor > 0 ? r.runsFor / r.oversFor : 0;
    const againstRate = r.oversAgainst > 0 ? r.runsAgainst / r.oversAgainst : 0;
    return {
      ...r,
      nrr: r.played > 0 ? Number((forRate - againstRate).toFixed(2)) : 0,
      form: r.form.slice(-5),
    };
  });

  return rows
    .sort((a, b) => b.points - a.points || b.nrr - a.nrr || b.won - a.won || a.team.localeCompare(b.team))
    .map((row, idx) => ({
      ...row,
      qualified: idx < 2 && (allGroupPlayed || row.points >= 4),
    }));
}

export function createInitialTournament(
  season = 1,
  pastChampions: ChampionRecord[] = []
): TournamentState {
  const rotate = (season - 1) % SEASON_VENUES.length;
  const venueAt = (i: number) => SEASON_VENUES[(i + rotate) % SEASON_VENUES.length];

  const fixtures: TournamentFixture[] = [
    {
      id: `s${season}-g1`,
      order: 1,
      stage: 'group',
      stageLabel: 'Group A Match 1',
      group: 'A',
      venue: venueAt(0),
      teamA: 'India',
      teamB: 'Pakistan',
      status: 'live',
      result: null,
    },
    {
      id: `s${season}-g2`,
      order: 2,
      stage: 'group',
      stageLabel: 'Group B Match 1',
      group: 'B',
      venue: venueAt(1),
      teamA: 'England',
      teamB: 'South Africa',
      status: 'upcoming',
      result: null,
    },
    {
      id: `s${season}-g3`,
      order: 3,
      stage: 'group',
      stageLabel: 'Group A Match 2',
      group: 'A',
      venue: venueAt(2),
      teamA: 'Australia',
      teamB: 'Pakistan',
      status: 'upcoming',
      result: null,
    },
    {
      id: `s${season}-g4`,
      order: 4,
      stage: 'group',
      stageLabel: 'Group B Match 2',
      group: 'B',
      venue: venueAt(3),
      teamA: 'South Africa',
      teamB: 'New Zealand',
      status: 'upcoming',
      result: null,
    },
    {
      id: `s${season}-g5`,
      order: 5,
      stage: 'group',
      stageLabel: 'Group A Match 3',
      group: 'A',
      venue: venueAt(4),
      teamA: 'India',
      teamB: 'Australia',
      status: 'upcoming',
      result: null,
    },
    {
      id: `s${season}-g6`,
      order: 6,
      stage: 'group',
      stageLabel: 'Group B Match 3',
      group: 'B',
      venue: venueAt(5),
      teamA: 'England',
      teamB: 'New Zealand',
      status: 'upcoming',
      result: null,
    },
    {
      id: `s${season}-sf1`,
      order: 7,
      stage: 'semis',
      stageLabel: 'Semi-Final 1',
      venue: venueAt(6),
      teamA: null,
      teamB: null,
      placeholderA: 'Group A 1st',
      placeholderB: 'Group B 2nd',
      status: 'upcoming',
      result: null,
    },
    {
      id: `s${season}-sf2`,
      order: 8,
      stage: 'semis',
      stageLabel: 'Semi-Final 2',
      venue: venueAt(7),
      teamA: null,
      teamB: null,
      placeholderA: 'Group B 1st',
      placeholderB: 'Group A 2nd',
      status: 'upcoming',
      result: null,
    },
    {
      id: `s${season}-fn`,
      order: 9,
      stage: 'final',
      stageLabel: 'Final',
      venue: venueAt(8),
      teamA: null,
      teamB: null,
      placeholderA: 'Winner SF 1',
      placeholderB: 'Winner SF 2',
      status: 'upcoming',
      result: null,
    },
  ];

  return {
    id: 'champions-t20',
    name: 'Champions T5 Cup',
    season,
    stage: 'group',
    currentFixtureId: fixtures[0].id,
    groupATeams: [...GROUP_A_TEAMS],
    groupBTeams: [...GROUP_B_TEAMS],
    fixtures,
    groupAStandings: computeGroupStandings(GROUP_A_TEAMS, fixtures, 'A'),
    groupBStandings: computeGroupStandings(GROUP_B_TEAMS, fixtures, 'B'),
    champion: null,
    runnerUp: null,
    pastChampions: [...pastChampions],
    playerStats: { batters: {}, bowlers: {} },
    updatedAt: new Date().toISOString(),
  };
}

export function getCurrentFixture(state: TournamentState): TournamentFixture {
  return (
    state.fixtures.find((f) => f.id === state.currentFixtureId) ??
    state.fixtures.find((f) => f.status === 'live') ??
    state.fixtures[state.fixtures.length - 1]
  );
}

export function formatMatchTitle(state: TournamentState, fixture: TournamentFixture): string {
  const pair =
    fixture.teamA && fixture.teamB ? `${fixture.teamA} vs ${fixture.teamB}` : fixture.stageLabel;
  return `${fixture.stageLabel}: ${pair}`;
}

export function resolveMatchResultFromBalls(params: {
  balls: BallRecord[];
  teamA: TeamName;
  teamB: TeamName;
  maxOvers: number;
  isKnockout: boolean;
  seedOrder?: [TeamName, TeamName];
}): TournamentMatchResult {
  const { balls, teamA, teamB, maxOvers, isKnockout } = params;
  const inn1 = balls.filter((b) => b.innings === 1);
  const inn2 = balls.filter((b) => b.innings === 2);

  const teamARuns = inn1.reduce((s, b) => s + b.totalRuns, 0);
  const teamAWickets = inn1.reduce((s, b) => s + (b.isWicket ? 1 : 0), 0);
  const teamALegalBalls = inn1.reduce((s, b) => s + (b.isLegal ? 1 : 0), 0);

  const teamBRuns = inn2.reduce((s, b) => s + b.totalRuns, 0);
  const teamBWickets = inn2.reduce((s, b) => s + (b.isWicket ? 1 : 0), 0);
  const teamBLegalBalls = inn2.reduce((s, b) => s + (b.isLegal ? 1 : 0), 0);

  let winner: TeamName | 'Tie';
  let summary: string;

  if (teamBRuns > teamARuns) {
    winner = teamB;
    const wktsLeft = Math.max(1, 10 - teamBWickets);
    summary = `${teamB} won by ${wktsLeft} ${wktsLeft === 1 ? 'wicket' : 'wickets'}`;
  } else if (teamARuns > teamBRuns) {
    winner = teamA;
    const margin = teamARuns - teamBRuns;
    summary = `${teamA} won by ${margin} ${margin === 1 ? 'run' : 'runs'}`;
  } else if (isKnockout) {
    // Knockout ties resolve by higher group seed (teamA in SF1/SF2 is always the group winner)
    winner = teamA;
    summary = `Match tied, ${teamA} won Super Over`;
  } else {
    winner = 'Tie';
    summary = 'Match tied';
  }

  return {
    teamA,
    teamB,
    winner,
    teamARuns,
    teamAWickets,
    teamALegalBalls,
    teamBRuns,
    teamBWickets,
    teamBLegalBalls,
    maxOvers,
    summary,
  };
}

/**
 * Records the completed result for the current fixture, recomputes NRR standings,
 * automatically qualifies top 2 teams per group into Semi-Finals, advances SF winners
 * into the Final, and crowns the Season Champion after the Final.
 */
export function recordFixtureResult(
  state: TournamentState,
  result: TournamentMatchResult,
  matchBalls?: BallRecord[]
): TournamentState {
  const fixtures = state.fixtures.map((f) => ({ ...f }));
  const currentIdx = fixtures.findIndex((f) => f.id === state.currentFixtureId);
  if (currentIdx === -1) return state;

  const current = fixtures[currentIdx];
  if (current.status === 'completed') return state;

  current.status = 'completed';
  current.result = result;

  const groupAStandings = computeGroupStandings(state.groupATeams, fixtures, 'A');
  const groupBStandings = computeGroupStandings(state.groupBTeams, fixtures, 'B');

  const allGroupDone = fixtures
    .filter((f) => f.stage === 'group')
    .every((f) => f.status === 'completed');

  if (allGroupDone) {
    const sf1 = fixtures.find((f) => f.id === `s${state.season}-sf1`);
    const sf2 = fixtures.find((f) => f.id === `s${state.season}-sf2`);
    if (sf1 && !sf1.teamA && !sf1.teamB) {
      sf1.teamA = groupAStandings[0].team;
      sf1.teamB = groupBStandings[1].team;
    }
    if (sf2 && !sf2.teamA && !sf2.teamB) {
      sf2.teamA = groupBStandings[0].team;
      sf2.teamB = groupAStandings[1].team;
    }
  }

  const sf1Done = fixtures.find((f) => f.id === `s${state.season}-sf1`);
  const sf2Done = fixtures.find((f) => f.id === `s${state.season}-sf2`);
  const finalFix = fixtures.find((f) => f.id === `s${state.season}-fn`);
  if (
    finalFix &&
    !finalFix.teamA &&
    !finalFix.teamB &&
    sf1Done?.status === 'completed' &&
    sf2Done?.status === 'completed' &&
    sf1Done.result &&
    sf2Done.result
  ) {
    const w1 = sf1Done.result.winner === 'Tie' ? sf1Done.result.teamA : sf1Done.result.winner;
    const w2 = sf2Done.result.winner === 'Tie' ? sf2Done.result.teamA : sf2Done.result.winner;
    finalFix.teamA = w1;
    finalFix.teamB = w2;
  }

  let stage: TournamentStage = state.stage;
  let champion = state.champion;
  let runnerUp = state.runnerUp;
  let pastChampions = [...state.pastChampions];

  const playerStats =
    matchBalls && matchBalls.length > 0
      ? mergeMatchBallsIntoSeasonStats(
          state.playerStats ?? EMPTY_SEASON_STATS,
          matchBalls,
          result.teamA,
          result.teamB
        )
      : state.playerStats ?? { batters: {}, bowlers: {} };

  if (current.stage === 'final') {
    stage = 'completed';
    const winner = result.winner === 'Tie' ? result.teamA : result.winner;
    const loser = winner === result.teamA ? result.teamB : result.teamA;
    champion = winner;
    runnerUp = loser;

    const finalBatters: ArchivedBatterLeader[] = Object.values(playerStats.batters)
      .map((b) => ({
        name: b.name,
        team: b.team,
        runs: b.runs,
        matches: b.matches,
        hsLabel: `${b.highestScore}${b.highestNotOut ? '*' : ''}`,
        strikeRate: b.ballsFaced > 0 ? Number(((b.runs / b.ballsFaced) * 100).toFixed(1)) : 0,
        fours: b.fours,
        sixes: b.sixes,
      }))
      .sort((a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate);

    const finalBowlers: ArchivedBowlerLeader[] = Object.values(playerStats.bowlers)
      .map((b) => ({
        name: b.name,
        team: b.team,
        wickets: b.wickets,
        matches: b.matches,
        bestLabel: `${b.bestWickets}/${b.bestRuns}`,
        economy: b.legalBalls > 0 ? calculateRunRate(b.runsConceded, b.legalBalls) : null,
      }))
      .sort((a, b) => b.wickets - a.wickets || (a.economy ?? 99) - (b.economy ?? 99));

    const matchResults: ArchivedFixtureResult[] = fixtures
      .filter((f) => f.status === 'completed' && f.result && f.teamA && f.teamB)
      .sort((a, b) => a.order - b.order)
      .map((f) => {
        const r = f.result!;
        return {
          order: f.order,
          stage: f.stage,
          stageLabel: f.stageLabel,
          venue: f.venue,
          teamA: f.teamA!,
          teamB: f.teamB!,
          teamAScore: `${r.teamARuns}/${r.teamAWickets} (${formatOvers(r.teamALegalBalls)})`,
          teamBScore: `${r.teamBRuns}/${r.teamBWickets} (${formatOvers(r.teamBLegalBalls)})`,
          winner: r.winner,
          summary: r.summary,
        };
      });

    const finalScorecard = matchResults.find((m) => m.stage === 'final') ?? null;
    const semiFinals = matchResults.filter((m) => m.stage === 'semis');

    const mapStanding = (rows: TournamentStanding[]): ArchivedStandingRow[] =>
      rows.map((s) => ({
        team: s.team,
        played: s.played,
        won: s.won,
        lost: s.lost,
        tied: s.tied,
        points: s.points,
        nrr: s.nrr,
        qualified: s.qualified,
      }));

    // Build team total extremes across completed innings in this season
    const teamTotals: Array<{
      team: TeamName;
      runs: number;
      wickets: number;
      overs: string;
      opponent: TeamName;
      stageLabel: string;
      legalBalls: number;
    }> = [];
    for (const f of fixtures) {
      if (f.status !== 'completed' || !f.result) continue;
      const r = f.result;
      if (r.teamALegalBalls > 0 || r.teamARuns > 0) {
        teamTotals.push({
          team: r.teamA,
          runs: r.teamARuns,
          wickets: r.teamAWickets,
          overs: formatOvers(r.teamALegalBalls),
          opponent: r.teamB,
          stageLabel: f.stageLabel,
          legalBalls: r.teamALegalBalls,
        });
      }
      if (r.teamBLegalBalls > 0 || r.teamBRuns > 0) {
        teamTotals.push({
          team: r.teamB,
          runs: r.teamBRuns,
          wickets: r.teamBWickets,
          overs: formatOvers(r.teamBLegalBalls),
          opponent: r.teamA,
          stageLabel: f.stageLabel,
          legalBalls: r.teamBLegalBalls,
        });
      }
    }
    const highestTeam = [...teamTotals].sort((a, b) => b.runs - a.runs || a.wickets - b.wickets)[0] ?? null;
    const lowestTeam = [...teamTotals].sort((a, b) => a.runs - b.runs || b.wickets - a.wickets)[0] ?? null;

    const rawBatters = Object.values(playerStats.batters);
    const rawBowlers = Object.values(playerStats.bowlers);

    const hsRaw = [...rawBatters].sort(
      (a, b) => b.highestScore - a.highestScore || Number(b.highestNotOut) - Number(a.highestNotOut) || b.runs - a.runs
    )[0];
    const sixesLead = [...finalBatters].sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)[0];
    const foursLead = [...finalBatters].sort((a, b) => b.fours - a.fours || b.runs - a.runs)[0];
    const boundariesLead = [...finalBatters]
      .sort((a, b) => b.fours + b.sixes - (a.fours + a.sixes) || b.runs - a.runs)[0];
    const srLead = [...finalBatters]
      .filter((b) => b.runs >= 10)
      .sort((a, b) => b.strikeRate - a.strikeRate || b.runs - a.runs)[0] ?? finalBatters[0];
    const econLead = [...rawBowlers]
      .filter((b) => b.legalBalls >= 6)
      .map((b) => ({
        name: b.name,
        team: b.team,
        wickets: b.wickets,
        bestLabel: `${b.bestWickets}/${b.bestRuns}`,
        economy: calculateRunRate(b.runsConceded, b.legalBalls),
      }))
      .sort((a, b) => a.economy - b.economy || b.wickets - a.wickets)[0];
    const figLead = [...rawBowlers]
      .filter((b) => b.bestWickets > 0)
      .sort((a, b) => b.bestWickets - a.bestWickets || a.bestRuns - b.bestRuns)[0];

    const records: ArchivedSeasonRecords = {
      highestScore: hsRaw && hsRaw.highestScore > 0
        ? {
            name: hsRaw.name,
            team: hsRaw.team,
            runs: hsRaw.highestScore,
            hsLabel: `${hsRaw.highestScore}${hsRaw.highestNotOut ? '*' : ''}`,
            strikeRate: hsRaw.ballsFaced > 0 ? Number(((hsRaw.runs / hsRaw.ballsFaced) * 100).toFixed(1)) : 0,
          }
        : null,
      mostSixes: sixesLead && sixesLead.sixes > 0
        ? { name: sixesLead.name, team: sixesLead.team, sixes: sixesLead.sixes, runs: sixesLead.runs }
        : null,
      mostFours: foursLead && foursLead.fours > 0
        ? { name: foursLead.name, team: foursLead.team, fours: foursLead.fours, runs: foursLead.runs }
        : null,
      mostBoundaries: boundariesLead && boundariesLead.fours + boundariesLead.sixes > 0
        ? {
            name: boundariesLead.name,
            team: boundariesLead.team,
            fours: boundariesLead.fours,
            sixes: boundariesLead.sixes,
            boundaries: boundariesLead.fours + boundariesLead.sixes,
          }
        : null,
      bestStrikeRate: srLead && srLead.runs > 0
        ? { name: srLead.name, team: srLead.team, strikeRate: srLead.strikeRate, runs: srLead.runs }
        : null,
      bestEconomy: econLead
        ? { name: econLead.name, team: econLead.team, economy: econLead.economy, wickets: econLead.wickets, bestLabel: econLead.bestLabel }
        : null,
      bestFigures: figLead
        ? {
            name: figLead.name,
            team: figLead.team,
            bestLabel: `${figLead.bestWickets}/${figLead.bestRuns}`,
            wickets: figLead.bestWickets,
            economy: figLead.legalBalls > 0 ? calculateRunRate(figLead.runsConceded, figLead.legalBalls) : null,
          }
        : null,
      highestTeamTotal: highestTeam
        ? {
            team: highestTeam.team,
            runs: highestTeam.runs,
            wickets: highestTeam.wickets,
            overs: highestTeam.overs,
            opponent: highestTeam.opponent,
            stageLabel: highestTeam.stageLabel,
          }
        : null,
      lowestTeamTotal: lowestTeam
        ? {
            team: lowestTeam.team,
            runs: lowestTeam.runs,
            wickets: lowestTeam.wickets,
            overs: lowestTeam.overs,
            opponent: lowestTeam.opponent,
            stageLabel: lowestTeam.stageLabel,
          }
        : null,
    };

    pastChampions = [
      {
        season: state.season,
        champion: winner,
        runnerUp: loser,
        summary: result.summary,
        completedAt: new Date().toISOString(),
        orangeCap: finalBatters.length > 0 && finalBatters[0].runs > 0 ? finalBatters[0] : null,
        purpleCap: finalBowlers.length > 0 && finalBowlers[0].wickets > 0 ? finalBowlers[0] : null,
        topBatters: finalBatters.slice(0, 5),
        topBowlers: finalBowlers.slice(0, 5),
        finalScorecard,
        semiFinals,
        matchResults,
        finalStandings: {
          groupA: mapStanding(groupAStandings),
          groupB: mapStanding(groupBStandings),
        },
        records,
      },
      ...pastChampions,
    ].slice(0, 30);
  } else {
    const nextUpcoming = fixtures.find((f) => f.status === 'upcoming');
    stage = nextUpcoming ? nextUpcoming.stage : 'completed';
  }

  return {
    ...state,
    stage,
    fixtures,
    groupAStandings,
    groupBStandings,
    champion,
    runnerUp,
    pastChampions,
    playerStats,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Advances the tournament to the next scheduled fixture.
 * If the current season Final has already completed, starts Season N+1 preserving past champions.
 */
export function advanceTournamentFixture(state: TournamentState): {
  state: TournamentState;
  fixture: TournamentFixture;
  newSeasonStarted: boolean;
} {
  if (state.stage === 'completed') {
    const fresh = createInitialTournament(state.season + 1, state.pastChampions);
    return { state: fresh, fixture: fresh.fixtures[0], newSeasonStarted: true };
  }

  const fixtures = state.fixtures.map((f) => ({ ...f }));
  const next = fixtures.find((f) => f.status === 'upcoming');
  if (!next || !next.teamA || !next.teamB) {
    const fresh = createInitialTournament(state.season + 1, state.pastChampions);
    return { state: fresh, fixture: fresh.fixtures[0], newSeasonStarted: true };
  }

  for (const f of fixtures) {
    if (f.status === 'live') f.status = 'completed';
  }
  next.status = 'live';

  const updated: TournamentState = {
    ...state,
    stage: next.stage,
    currentFixtureId: next.id,
    fixtures,
    updatedAt: new Date().toISOString(),
  };
  return { state: updated, fixture: next, newSeasonStarted: false };
}

export function getTrophyCounts(pastChampions: ChampionRecord[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of pastChampions) {
    counts[item.champion] = (counts[item.champion] ?? 0) + 1;
  }
  return counts;
}

function cloneSeasonStats(base: SeasonPlayerStats | undefined): SeasonPlayerStats {
  const src = base ?? EMPTY_SEASON_STATS;
  const batters: Record<string, SeasonBatterStats> = {};
  for (const [k, v] of Object.entries(src.batters ?? {})) {
    batters[k] = { ...v };
  }
  const bowlers: Record<string, SeasonBowlerStats> = {};
  for (const [k, v] of Object.entries(src.bowlers ?? {})) {
    bowlers[k] = { ...v };
  }
  return { batters, bowlers };
}

function isBetterFigures(wA: number, rA: number, wB: number, rB: number): boolean {
  if (wA !== wB) return wA > wB;
  return rA < rB;
}

export function mergeMatchBallsIntoSeasonStats(
  base: SeasonPlayerStats | undefined,
  balls: BallRecord[],
  teamA: string,
  teamB: string
): SeasonPlayerStats {
  const next = cloneSeasonStats(base);
  if (balls.length === 0) return next;

  const sorted = [...balls].sort((a, b) => a.seq - b.seq);
  const participants = new Map<string, { name: string; team: string }>();

  const matchBatters = new Map<
    string,
    {
      name: string;
      team: string;
      runs: number;
      ballsFaced: number;
      fours: number;
      sixes: number;
      isOut: boolean;
    }
  >();

  const matchBowlers = new Map<
    string,
    {
      name: string;
      team: string;
      wickets: number;
      runsConceded: number;
      legalBalls: number;
      maidens: number;
    }
  >();

  const bowlerOverRuns = new Map<string, { key: string; runs: number; legalBalls: number }>();

  for (const ball of sorted) {
    const batTeam = ball.innings === 1 ? teamA : teamB;
    const bowlTeam = ball.innings === 1 ? teamB : teamA;

    const batKey = `${batTeam}:${ball.batter}`;
    participants.set(batKey, { name: ball.batter, team: batTeam });
    let bat = matchBatters.get(batKey);
    if (!bat) {
      bat = {
        name: ball.batter,
        team: batTeam,
        runs: 0,
        ballsFaced: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
      };
      matchBatters.set(batKey, bat);
    }
    bat.runs += ball.runsBatter;
    if (ball.extraType !== 'wide') bat.ballsFaced += 1;
    if (ball.runsBatter === 4) bat.fours += 1;
    if (ball.runsBatter === 6) bat.sixes += 1;
    if (ball.isWicket) bat.isOut = true;

    const bowlKey = `${bowlTeam}:${ball.bowler}`;
    participants.set(bowlKey, { name: ball.bowler, team: bowlTeam });
    let bowl = matchBowlers.get(bowlKey);
    if (!bowl) {
      bowl = {
        name: ball.bowler,
        team: bowlTeam,
        wickets: 0,
        runsConceded: 0,
        legalBalls: 0,
        maidens: 0,
      };
      matchBowlers.set(bowlKey, bowl);
    }
    const charged = ball.extraType === 'bye' || ball.extraType === 'leg-bye' ? 0 : ball.totalRuns;
    bowl.runsConceded += charged;
    if (ball.isLegal) bowl.legalBalls += 1;
    if (ball.isWicket && ball.wicketType !== 'run out') bowl.wickets += 1;

    const overKey = `${ball.innings}:${ball.over}:${bowlKey}`;
    const ov = bowlerOverRuns.get(overKey) ?? { key: bowlKey, runs: 0, legalBalls: 0 };
    ov.runs += charged;
    if (ball.isLegal) ov.legalBalls += 1;
    bowlerOverRuns.set(overKey, ov);
  }

  for (const ov of bowlerOverRuns.values()) {
    if (ov.legalBalls >= 6 && ov.runs === 0) {
      const bowl = matchBowlers.get(ov.key);
      if (bowl) bowl.maidens += 1;
    }
  }

  for (const [key, m] of matchBatters.entries()) {
    const existing = next.batters[key];
    if (!existing) {
      next.batters[key] = {
        key,
        name: m.name,
        team: m.team,
        matches: 1,
        innings: 1,
        runs: m.runs,
        ballsFaced: m.ballsFaced,
        fours: m.fours,
        sixes: m.sixes,
        highestScore: m.runs,
        highestNotOut: !m.isOut,
        fifties: m.runs >= 50 ? 1 : 0,
        outs: m.isOut ? 1 : 0,
      };
    } else {
      existing.matches += 1;
      existing.innings += 1;
      existing.runs += m.runs;
      existing.ballsFaced += m.ballsFaced;
      existing.fours += m.fours;
      existing.sixes += m.sixes;
      if (
        m.runs > existing.highestScore ||
        (m.runs === existing.highestScore && !m.isOut && !existing.highestNotOut)
      ) {
        existing.highestScore = m.runs;
        existing.highestNotOut = !m.isOut;
      }
      if (m.runs >= 50) existing.fifties += 1;
      if (m.isOut) existing.outs += 1;
    }
  }

  for (const [key, m] of matchBowlers.entries()) {
    const existing = next.bowlers[key];
    if (!existing) {
      next.bowlers[key] = {
        key,
        name: m.name,
        team: m.team,
        matches: 1,
        wickets: m.wickets,
        runsConceded: m.runsConceded,
        legalBalls: m.legalBalls,
        maidens: m.maidens,
        bestWickets: m.wickets,
        bestRuns: m.runsConceded,
      };
    } else {
      existing.matches += 1;
      existing.wickets += m.wickets;
      existing.runsConceded += m.runsConceded;
      existing.legalBalls += m.legalBalls;
      existing.maidens += m.maidens;
      if (isBetterFigures(m.wickets, m.runsConceded, existing.bestWickets, existing.bestRuns)) {
        existing.bestWickets = m.wickets;
        existing.bestRuns = m.runsConceded;
      }
    }
  }

  for (const [key] of participants.entries()) {
    if (!matchBatters.has(key) && next.batters[key]) {
      next.batters[key].matches += 1;
    }
    if (!matchBowlers.has(key) && next.bowlers[key]) {
      next.bowlers[key].matches += 1;
    }
  }

  return next;
}

export function computeTournamentLeaders(params: {
  tournament: TournamentState | null;
  liveBalls: BallRecord[];
  liveTeamA: string;
  liveTeamB: string;
  scope: 'season' | 'match';
}): TournamentStatsSummary {
  const { tournament, liveBalls, liveTeamA, liveTeamB, scope } = params;

  let stats: SeasonPlayerStats;
  let matchesCount: number;

  if (scope === 'match') {
    stats = mergeMatchBallsIntoSeasonStats(EMPTY_SEASON_STATS, liveBalls, liveTeamA, liveTeamB);
    matchesCount = liveBalls.length > 0 ? 1 : 0;
  } else {
    const completedCount = tournament
      ? tournament.fixtures.filter((f) => f.status === 'completed' && f.result).length
      : 0;
    const currentFixture = tournament ? getCurrentFixture(tournament) : null;
    const currentAlreadyRecorded = currentFixture?.status === 'completed';
    const baseStats = tournament?.playerStats ?? EMPTY_SEASON_STATS;
    const mergeLive = liveBalls.length > 0 && !currentAlreadyRecorded;

    stats = mergeLive
      ? mergeMatchBallsIntoSeasonStats(baseStats, liveBalls, liveTeamA, liveTeamB)
      : cloneSeasonStats(baseStats);
    matchesCount = completedCount + (mergeLive ? 1 : 0);
  }

  const batters: TournamentBatterRow[] = Object.values(stats.batters)
    .map((b) => ({
      ...b,
      average: b.outs > 0 ? Number((b.runs / b.outs).toFixed(1)) : null,
      strikeRate: b.ballsFaced > 0 ? Number(((b.runs / b.ballsFaced) * 100).toFixed(1)) : 0,
      boundaries: b.fours + b.sixes,
      hsLabel: `${b.highestScore}${b.highestNotOut ? '*' : ''}`,
    }))
    .sort((a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate || a.ballsFaced - b.ballsFaced);

  const bowlers: TournamentBowlerRow[] = Object.values(stats.bowlers)
    .map((b) => ({
      ...b,
      overs: formatOvers(b.legalBalls),
      economy: b.legalBalls > 0 ? calculateRunRate(b.runsConceded, b.legalBalls) : null,
      bestLabel: `${b.bestWickets}/${b.bestRuns}`,
    }))
    .sort(
      (a, b) =>
        b.wickets - a.wickets ||
        (a.economy ?? 99) - (b.economy ?? 99) ||
        a.runsConceded - b.runsConceded
    );

  const highestScore =
    batters.length > 0
      ? [...batters].sort(
          (a, b) =>
            b.highestScore - a.highestScore ||
            Number(b.highestNotOut) - Number(a.highestNotOut) ||
            b.runs - a.runs
        )[0]
      : null;

  const mostSixes =
    [...batters].filter((b) => b.sixes > 0).sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)[0] ??
    null;

  const mostFours =
    [...batters].filter((b) => b.fours > 0).sort((a, b) => b.fours - a.fours || b.runs - a.runs)[0] ??
    null;

  const bestStrikeRate =
    [...batters]
      .filter((b) => b.ballsFaced >= 4)
      .sort((a, b) => b.strikeRate - a.strikeRate || b.runs - a.runs)[0] ?? null;

  const bestEconomy =
    [...bowlers]
      .filter((b) => b.legalBalls >= 6 && b.economy !== null)
      .sort((a, b) => (a.economy ?? 99) - (b.economy ?? 99) || b.wickets - a.wickets)[0] ?? null;

  const bestFigures =
    bowlers.length > 0
      ? [...bowlers].sort((a, b) =>
          isBetterFigures(b.bestWickets, b.bestRuns, a.bestWickets, a.bestRuns)
            ? 1
            : isBetterFigures(a.bestWickets, a.bestRuns, b.bestWickets, b.bestRuns)
            ? -1
            : b.wickets - a.wickets
        )[0]
      : null;

  return {
    scope,
    matchesCount,
    batters,
    bowlers,
    orangeCap: batters.length > 0 && batters[0].runs > 0 ? batters[0] : null,
    purpleCap: bowlers.length > 0 && bowlers[0].wickets > 0 ? bowlers[0] : null,
    highestScore,
    mostSixes,
    mostFours,
    bestStrikeRate,
    bestEconomy,
    bestFigures,
  };
}
