import { calculateRunRate, formatOvers } from './cricket';
import type { BallRecord, MatchStatus, ScoreboardSnapshot } from './types';

export type PlayerRole = 'BAT' | 'WK' | 'AR' | 'BOWL';

export interface SquadPlayer {
  name: string;
  role: PlayerRole;
  roleLabel: string;
  isCaptain?: boolean;
  isWicketKeeper?: boolean;
  battingStyle: string;
  bowlingStyle?: string;
}

export const TEAM_SQUADS: Record<'India' | 'Australia', SquadPlayer[]> = {
  India: [
    { name: 'R. Sharma', role: 'BAT', roleLabel: 'Opener', isCaptain: true, battingStyle: 'Right-hand bat' },
    { name: 'S. Gill', role: 'BAT', roleLabel: 'Opener', battingStyle: 'Right-hand bat' },
    { name: 'V. Kohli', role: 'BAT', roleLabel: 'Top order', battingStyle: 'Right-hand bat' },
    { name: 'S. Yadav', role: 'BAT', roleLabel: 'Middle order', battingStyle: 'Right-hand bat' },
    { name: 'H. Pandya', role: 'AR', roleLabel: 'All-rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast-med' },
    { name: 'R. Jadeja', role: 'AR', roleLabel: 'All-rounder', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm orthodox' },
    { name: 'A. Patel', role: 'AR', roleLabel: 'All-rounder', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm orthodox' },
    { name: 'J. Bumrah', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast' },
    { name: 'K. Yadav', role: 'BOWL', roleLabel: 'Wrist spinner', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm wrist spin' },
    { name: 'M. Shami', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast' },
    { name: 'A. Singh', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm fast-med' },
  ],
  Australia: [
    { name: 'D. Warner', role: 'BAT', roleLabel: 'Opener', battingStyle: 'Left-hand bat' },
    { name: 'T. Head', role: 'BAT', roleLabel: 'Opener', battingStyle: 'Left-hand bat' },
    { name: 'M. Marsh', role: 'AR', roleLabel: 'All-rounder', isCaptain: true, battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast-med' },
    { name: 'G. Maxwell', role: 'AR', roleLabel: 'All-rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm off break' },
    { name: 'M. Stoinis', role: 'AR', roleLabel: 'All-rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm medium' },
    { name: 'T. David', role: 'BAT', roleLabel: 'Finisher', battingStyle: 'Right-hand bat' },
    { name: 'M. Wade', role: 'WK', roleLabel: 'Wicketkeeper', isWicketKeeper: true, battingStyle: 'Left-hand bat' },
    { name: 'P. Cummins', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast' },
    { name: 'M. Starc', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm fast' },
    { name: 'A. Zampa', role: 'BOWL', roleLabel: 'Leg spinner', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm leg break' },
    { name: 'J. Hazlewood', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Left-hand bat', bowlingStyle: 'Right-arm fast-med' },
  ],
};

export interface PartnershipSummary {
  runs: number;
  balls: number;
  runRate: number;
  wicketNumber: number;
}

export function computePartnership(balls: BallRecord[], innings: number): PartnershipSummary | null {
  const innBalls = [...balls]
    .filter((b) => b.innings === innings)
    .sort((a, b) => a.seq - b.seq);
  if (innBalls.length === 0) return null;

  let runs = 0;
  let legalOrNoBallCount = 0;
  let wickets = 0;
  for (const ball of innBalls) {
    if (ball.isWicket) {
      wickets += 1;
      runs = 0;
      legalOrNoBallCount = 0;
      continue;
    }
    runs += ball.totalRuns;
    if (ball.extraType !== 'wide') {
      legalOrNoBallCount += 1;
    }
  }
  return {
    runs,
    balls: legalOrNoBallCount,
    runRate: calculateRunRate(runs, legalOrNoBallCount),
    wicketNumber: wickets + 1,
  };
}

export function computeProjectedScore(
  scoreboard: Pick<ScoreboardSnapshot, 'innings' | 'runs' | 'legalBalls' | 'runRate'>,
  maxOvers: number
): number | null {
  if (scoreboard.innings !== 1 || scoreboard.legalBalls < 3) return null;
  if (scoreboard.legalBalls >= maxOvers * 6) return scoreboard.runs;
  return Math.max(scoreboard.runs, Math.round(scoreboard.runRate * maxOvers));
}

export function computeWinProbability(params: {
  scoreboard: Pick<
    ScoreboardSnapshot,
    'innings' | 'runs' | 'wickets' | 'legalBalls' | 'target' | 'runsNeeded' | 'ballsRemaining' | 'runRate' | 'requiredRunRate'
  >;
  status: MatchStatus;
  teamA: string;
  teamB: string;
}): { teamAPct: number; teamBPct: number } | null {
  const { scoreboard, status } = params;
  if (scoreboard.innings !== 2 || scoreboard.target === null) return null;

  if (scoreboard.runs >= scoreboard.target) {
    return { teamAPct: 0, teamBPct: 100 };
  }
  if (status === 'completed' || (scoreboard.ballsRemaining ?? 0) === 0 || scoreboard.wickets >= 10) {
    if (scoreboard.runs === scoreboard.target - 1) {
      return { teamAPct: 50, teamBPct: 50 };
    }
    return { teamAPct: 100, teamBPct: 0 };
  }

  const ballsLeft = Math.max(1, scoreboard.ballsRemaining ?? 1);
  const runsNeeded = Math.max(0, scoreboard.runsNeeded ?? 0);
  const wicketsInHand = Math.max(0, 10 - scoreboard.wickets);
  const rrr = runsNeeded / (ballsLeft / 6);
  const parRrr = 9.5 + (wicketsInHand - 6) * 0.65;
  const advantage = (parRrr - rrr) * 0.34 + (wicketsInHand - 6) * 0.22;
  const rawTeamB = 100 / (1 + Math.exp(-advantage));
  const teamBPct = Math.max(3, Math.min(97, Math.round(rawTeamB)));
  return { teamAPct: 100 - teamBPct, teamBPct };
}

export interface MatchBatterLeader {
  name: string;
  team: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  boundaries: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string | null;
}

export interface MatchBowlerLeader {
  name: string;
  team: string;
  wickets: number;
  runsConceded: number;
  legalBalls: number;
  overs: string;
  economy: number | null;
  maidens: number;
}

export interface MatchLeadersSummary {
  batters: MatchBatterLeader[];
  bowlers: MatchBowlerLeader[];
  topScorer: MatchBatterLeader | null;
  mostSixes: MatchBatterLeader | null;
  mostFours: MatchBatterLeader | null;
  mostBoundaries: MatchBatterLeader | null;
  bestStrikeRate: MatchBatterLeader | null;
  topWicketTaker: MatchBowlerLeader | null;
  bestEconomy: MatchBowlerLeader | null;
  totalFours: number;
  totalSixes: number;
  totalWickets: number;
  totalRuns: number;
}

export function computeMatchLeaders(
  balls: BallRecord[],
  teamA = 'India',
  teamB = 'Australia'
): MatchLeadersSummary {
  const batterMap = new Map<string, MatchBatterLeader>();
  const bowlerMap = new Map<string, MatchBowlerLeader>();
  const bowlerOverRuns = new Map<string, { bowler: string; runs: number; legalBalls: number }>();

  let totalFours = 0;
  let totalSixes = 0;
  let totalWickets = 0;
  let totalRuns = 0;

  for (const ball of [...balls].sort((a, b) => a.seq - b.seq)) {
    const batTeam = ball.innings === 1 ? teamA : teamB;
    const bowlTeam = ball.innings === 1 ? teamB : teamA;
    totalRuns += ball.totalRuns;
    if (ball.runsBatter === 4) totalFours += 1;
    if (ball.runsBatter === 6) totalSixes += 1;
    if (ball.isWicket) totalWickets += 1;

    let bat = batterMap.get(`${batTeam}:${ball.batter}`);
    if (!bat) {
      bat = {
        name: ball.batter,
        team: batTeam,
        runs: 0,
        ballsFaced: 0,
        fours: 0,
        sixes: 0,
        boundaries: 0,
        strikeRate: 0,
        isOut: false,
        dismissal: null,
      };
      batterMap.set(`${batTeam}:${ball.batter}`, bat);
    }
    bat.runs += ball.runsBatter;
    if (ball.extraType !== 'wide') bat.ballsFaced += 1;
    if (ball.runsBatter === 4) bat.fours += 1;
    if (ball.runsBatter === 6) bat.sixes += 1;
    bat.boundaries = bat.fours + bat.sixes;
    bat.strikeRate = bat.ballsFaced > 0 ? Number(((bat.runs / bat.ballsFaced) * 100).toFixed(1)) : 0;
    if (ball.isWicket) {
      bat.isOut = true;
      bat.dismissal = `${ball.wicketType || 'out'} b ${ball.bowler}`;
    }

    let bowl = bowlerMap.get(`${bowlTeam}:${ball.bowler}`);
    if (!bowl) {
      bowl = {
        name: ball.bowler,
        team: bowlTeam,
        wickets: 0,
        runsConceded: 0,
        legalBalls: 0,
        overs: '0.0',
        economy: null,
        maidens: 0,
      };
      bowlerMap.set(`${bowlTeam}:${ball.bowler}`, bowl);
    }
    const charged = ball.extraType === 'bye' || ball.extraType === 'leg-bye' ? 0 : ball.totalRuns;
    bowl.runsConceded += charged;
    if (ball.isLegal) bowl.legalBalls += 1;
    if (ball.isWicket && ball.wicketType !== 'run out') bowl.wickets += 1;
    bowl.overs = formatOvers(bowl.legalBalls);
    bowl.economy = bowl.legalBalls > 0 ? calculateRunRate(bowl.runsConceded, bowl.legalBalls) : null;

    const overKey = `${ball.innings}:${ball.over}:${bowlTeam}:${ball.bowler}`;
    const ov = bowlerOverRuns.get(overKey) || { bowler: `${bowlTeam}:${ball.bowler}`, runs: 0, legalBalls: 0 };
    ov.runs += charged;
    if (ball.isLegal) ov.legalBalls += 1;
    bowlerOverRuns.set(overKey, ov);
  }

  for (const ov of bowlerOverRuns.values()) {
    if (ov.legalBalls >= 6 && ov.runs === 0) {
      const bw = bowlerMap.get(ov.bowler);
      if (bw) bw.maidens += 1;
    }
  }

  const batters = [...batterMap.values()].sort(
    (a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate || a.ballsFaced - b.ballsFaced
  );
  const bowlers = [...bowlerMap.values()].sort(
    (a, b) =>
      b.wickets - a.wickets ||
      (a.economy ?? 99) - (b.economy ?? 99) ||
      a.runsConceded - b.runsConceded
  );

  const eligibleSr = batters.filter((b) => b.ballsFaced >= 4);
  const eligibleEco = bowlers.filter((b) => b.legalBalls >= 6 && b.economy !== null);

  return {
    batters,
    bowlers,
    topScorer: batters[0] ?? null,
    mostSixes: [...batters].filter((b) => b.sixes > 0).sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)[0] ?? null,
    mostFours: [...batters].filter((b) => b.fours > 0).sort((a, b) => b.fours - a.fours || b.runs - a.runs)[0] ?? null,
    mostBoundaries: [...batters].filter((b) => b.boundaries > 0).sort((a, b) => b.boundaries - a.boundaries || b.sixes - a.sixes)[0] ?? null,
    bestStrikeRate: [...eligibleSr].sort((a, b) => b.strikeRate - a.strikeRate || b.runs - a.runs)[0] ?? null,
    topWicketTaker: bowlers.filter((b) => b.wickets > 0)[0] ?? bowlers[0] ?? null,
    bestEconomy: [...eligibleEco].sort((a, b) => (a.economy ?? 99) - (b.economy ?? 99))[0] ?? null,
    totalFours,
    totalSixes,
    totalWickets,
    totalRuns,
  };
}

export type TournamentStageKey = 'group' | 'super4' | 'semis' | 'final';

export interface TournamentStanding {
  team: string;
  short: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  points: number;
  nrr: number;
  form: Array<'W' | 'L' | 'T'>;
  qualified?: boolean;
}

export interface TournamentFixture {
  id: string;
  stage: TournamentStageKey;
  stageLabel: string;
  teamA: string;
  teamB: string;
  venue: string;
  status: 'completed' | 'live' | 'upcoming';
  summary: string;
}

export interface SeriesHistoryRecord {
  indiaWins: number;
  australiaWins: number;
  ties: number;
  recentResults: Array<{ matchNumber: number; winner: 'India' | 'Australia' | 'Tie'; summary: string }>;
}

export const EMPTY_SERIES_HISTORY: SeriesHistoryRecord = {
  indiaWins: 0,
  australiaWins: 0,
  ties: 0,
  recentResults: [],
};

const BASE_STANDINGS: TournamentStanding[] = [
  { team: 'India', short: 'IND', played: 4, won: 3, lost: 1, tied: 0, points: 6, nrr: 1.42, form: ['W', 'W', 'L', 'W'] },
  { team: 'Australia', short: 'AUS', played: 4, won: 3, lost: 1, tied: 0, points: 6, nrr: 1.18, form: ['W', 'L', 'W', 'W'] },
  { team: 'South Africa', short: 'SA', played: 4, won: 2, lost: 2, tied: 0, points: 4, nrr: 0.34, form: ['L', 'W', 'W', 'L'] },
  { team: 'England', short: 'ENG', played: 4, won: 2, lost: 2, tied: 0, points: 4, nrr: 0.08, form: ['W', 'L', 'L', 'W'] },
  { team: 'New Zealand', short: 'NZ', played: 4, won: 1, lost: 3, tied: 0, points: 2, nrr: -0.76, form: ['L', 'L', 'W', 'L'] },
  { team: 'Pakistan', short: 'PAK', played: 4, won: 1, lost: 3, tied: 0, points: 2, nrr: -1.12, form: ['L', 'W', 'L', 'L'] },
];

export function buildTournamentStandings(series: SeriesHistoryRecord): TournamentStanding[] {
  const rows = BASE_STANDINGS.map((row) => ({ ...row, form: [...row.form] }));
  const ind = rows.find((r) => r.team === 'India')!;
  const aus = rows.find((r) => r.team === 'Australia')!;

  const extraMatches = series.indiaWins + series.australiaWins + series.ties;
  if (extraMatches > 0) {
    ind.played += extraMatches;
    aus.played += extraMatches;
    ind.won += series.indiaWins;
    ind.lost += series.australiaWins;
    ind.tied += series.ties;
    ind.points = ind.won * 2 + ind.tied;

    aus.won += series.australiaWins;
    aus.lost += series.indiaWins;
    aus.tied += series.ties;
    aus.points = aus.won * 2 + aus.tied;

    const nrrShift = (series.indiaWins - series.australiaWins) * 0.12;
    ind.nrr = Number((ind.nrr + nrrShift).toFixed(2));
    aus.nrr = Number((aus.nrr - nrrShift).toFixed(2));

    for (const res of [...series.recentResults].reverse().slice(0, 4)) {
      if (res.winner === 'India') {
        ind.form.push('W');
        aus.form.push('L');
      } else if (res.winner === 'Australia') {
        ind.form.push('L');
        aus.form.push('W');
      } else {
        ind.form.push('T');
        aus.form.push('T');
      }
    }
    ind.form = ind.form.slice(-5);
    aus.form = aus.form.slice(-5);
  }

  return rows
    .sort((a, b) => b.points - a.points || b.nrr - a.nrr || b.won - a.won)
    .map((row, idx) => ({ ...row, qualified: idx < 4 }));
}

export const TOURNAMENT_FIXTURES: TournamentFixture[] = [
  {
    id: 'g1',
    stage: 'group',
    stageLabel: 'Group Stage',
    teamA: 'India',
    teamB: 'Pakistan',
    venue: 'Melbourne',
    status: 'completed',
    summary: 'India won by 6 wickets',
  },
  {
    id: 'g2',
    stage: 'group',
    stageLabel: 'Group Stage',
    teamA: 'Australia',
    teamB: 'England',
    venue: 'Sydney',
    status: 'completed',
    summary: 'Australia won by 14 runs',
  },
  {
    id: 's1',
    stage: 'super4',
    stageLabel: 'Super 4',
    teamA: 'South Africa',
    teamB: 'England',
    venue: 'Adelaide',
    status: 'completed',
    summary: 'South Africa won by 4 wickets',
  },
  {
    id: 'sf1',
    stage: 'semis',
    stageLabel: 'Semi-Final 1',
    teamA: 'India',
    teamB: 'Australia',
    venue: 'Mumbai',
    status: 'live',
    summary: 'Live match in progress',
  },
  {
    id: 'sf2',
    stage: 'semis',
    stageLabel: 'Semi-Final 2',
    teamA: 'South Africa',
    teamB: 'England',
    venue: 'Bengaluru',
    status: 'upcoming',
    summary: 'Scheduled next',
  },
  {
    id: 'fn1',
    stage: 'final',
    stageLabel: 'Final',
    teamA: 'Winner SF 1',
    teamB: 'Winner SF 2',
    venue: 'Ahmedabad',
    status: 'upcoming',
    summary: 'Championship decider',
  },
];
