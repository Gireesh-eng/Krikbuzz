export type TeamName =
  | 'India'
  | 'Australia'
  | 'England'
  | 'South Africa'
  | 'New Zealand'
  | 'Pakistan';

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

export interface TeamRoster {
  name: TeamName;
  short: string;
  accentHex: string;
  players: SquadPlayer[];
  bowlers: string[];
}

export const ALL_TEAMS: TeamName[] = [
  'India',
  'Australia',
  'Pakistan',
  'England',
  'South Africa',
  'New Zealand',
];

export const TEAM_ROSTERS: Record<TeamName, TeamRoster> = {
  India: {
    name: 'India',
    short: 'IND',
    accentHex: '#3B82F6',
    players: [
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
    bowlers: ['J. Bumrah', 'M. Shami', 'A. Singh', 'H. Pandya', 'K. Yadav'],
  },
  Australia: {
    name: 'Australia',
    short: 'AUS',
    accentHex: '#F59E0B',
    players: [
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
    bowlers: ['M. Starc', 'P. Cummins', 'J. Hazlewood', 'A. Zampa', 'G. Maxwell'],
  },
  England: {
    name: 'England',
    short: 'ENG',
    accentHex: '#EF4444',
    players: [
      { name: 'P. Salt', role: 'BAT', roleLabel: 'Opener', battingStyle: 'Right-hand bat' },
      { name: 'J. Buttler', role: 'WK', roleLabel: 'Wicketkeeper', isCaptain: true, isWicketKeeper: true, battingStyle: 'Right-hand bat' },
      { name: 'W. Jacks', role: 'AR', roleLabel: 'All-rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm off break' },
      { name: 'J. Bairstow', role: 'BAT', roleLabel: 'Middle order', battingStyle: 'Right-hand bat' },
      { name: 'H. Brook', role: 'BAT', roleLabel: 'Middle order', battingStyle: 'Right-hand bat' },
      { name: 'L. Livingstone', role: 'AR', roleLabel: 'All-rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm spin' },
      { name: 'S. Curran', role: 'AR', roleLabel: 'All-rounder', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm fast-med' },
      { name: 'J. Archer', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast' },
      { name: 'M. Wood', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast' },
      { name: 'A. Rashid', role: 'BOWL', roleLabel: 'Leg spinner', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm leg break' },
      { name: 'R. Topley', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Left-arm fast-med' },
    ],
    bowlers: ['J. Archer', 'M. Wood', 'S. Curran', 'A. Rashid', 'R. Topley'],
  },
  'South Africa': {
    name: 'South Africa',
    short: 'SA',
    accentHex: '#10B981',
    players: [
      { name: 'Q. de Kock', role: 'WK', roleLabel: 'Wicketkeeper', isWicketKeeper: true, battingStyle: 'Left-hand bat' },
      { name: 'R. Hendricks', role: 'BAT', roleLabel: 'Opener', battingStyle: 'Right-hand bat' },
      { name: 'A. Markram', role: 'AR', roleLabel: 'All-rounder', isCaptain: true, battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm off break' },
      { name: 'H. Klaasen', role: 'BAT', roleLabel: 'Middle order', battingStyle: 'Right-hand bat' },
      { name: 'D. Miller', role: 'BAT', roleLabel: 'Finisher', battingStyle: 'Left-hand bat' },
      { name: 'T. Stubbs', role: 'BAT', roleLabel: 'Finisher', battingStyle: 'Right-hand bat' },
      { name: 'M. Jansen', role: 'AR', roleLabel: 'All-rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Left-arm fast' },
      { name: 'K. Rabada', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Left-hand bat', bowlingStyle: 'Right-arm fast' },
      { name: 'A. Nortje', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast' },
      { name: 'K. Maharaj', role: 'BOWL', roleLabel: 'Left-arm spin', battingStyle: 'Right-hand bat', bowlingStyle: 'Left-arm orthodox' },
      { name: 'T. Shamsi', role: 'BOWL', roleLabel: 'Wrist spinner', battingStyle: 'Right-hand bat', bowlingStyle: 'Left-arm wrist spin' },
    ],
    bowlers: ['K. Rabada', 'A. Nortje', 'M. Jansen', 'K. Maharaj', 'T. Shamsi'],
  },
  'New Zealand': {
    name: 'New Zealand',
    short: 'NZ',
    accentHex: '#94A3B8',
    players: [
      { name: 'D. Conway', role: 'WK', roleLabel: 'Wicketkeeper', isWicketKeeper: true, battingStyle: 'Left-hand bat' },
      { name: 'F. Allen', role: 'BAT', roleLabel: 'Opener', battingStyle: 'Right-hand bat' },
      { name: 'K. Williamson', role: 'BAT', roleLabel: 'Top order', isCaptain: true, battingStyle: 'Right-hand bat' },
      { name: 'D. Mitchell', role: 'AR', roleLabel: 'All-rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm medium' },
      { name: 'G. Phillips', role: 'AR', roleLabel: 'All-rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm off break' },
      { name: 'M. Chapman', role: 'BAT', roleLabel: 'Finisher', battingStyle: 'Left-hand bat' },
      { name: 'M. Santner', role: 'AR', roleLabel: 'All-rounder', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm orthodox' },
      { name: 'T. Southee', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast-med' },
      { name: 'L. Ferguson', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast' },
      { name: 'T. Boult', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Left-arm fast-med' },
      { name: 'I. Sodhi', role: 'BOWL', roleLabel: 'Leg spinner', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm leg break' },
    ],
    bowlers: ['T. Boult', 'T. Southee', 'L. Ferguson', 'M. Santner', 'I. Sodhi'],
  },
  Pakistan: {
    name: 'Pakistan',
    short: 'PAK',
    accentHex: '#22C55E',
    players: [
      { name: 'M. Rizwan', role: 'WK', roleLabel: 'Wicketkeeper', isWicketKeeper: true, battingStyle: 'Right-hand bat' },
      { name: 'B. Azam', role: 'BAT', roleLabel: 'Opener', isCaptain: true, battingStyle: 'Right-hand bat' },
      { name: 'S. Ayub', role: 'BAT', roleLabel: 'Top order', battingStyle: 'Left-hand bat' },
      { name: 'F. Zaman', role: 'BAT', roleLabel: 'Middle order', battingStyle: 'Left-hand bat' },
      { name: 'I. Ahmed', role: 'AR', roleLabel: 'All-rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm off break' },
      { name: 'S. Khan', role: 'AR', roleLabel: 'All-rounder', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm leg break' },
      { name: 'I. Wasim', role: 'AR', roleLabel: 'All-rounder', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm orthodox' },
      { name: 'S. Afridi', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm fast' },
      { name: 'N. Shah', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast' },
      { name: 'H. Rauf', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm fast' },
      { name: 'M. Amir', role: 'BOWL', roleLabel: 'Fast bowler', battingStyle: 'Left-hand bat', bowlingStyle: 'Left-arm fast' },
    ],
    bowlers: ['S. Afridi', 'N. Shah', 'H. Rauf', 'S. Khan', 'M. Amir'],
  },
};

export function resolveTeamRoster(teamName: string): TeamRoster {
  const exact = TEAM_ROSTERS[teamName as TeamName];
  if (exact) return exact;
  const lower = teamName.toLowerCase();
  for (const key of ALL_TEAMS) {
    if (lower.includes(key.toLowerCase())) return TEAM_ROSTERS[key];
  }
  return TEAM_ROSTERS.India;
}

export function getTeamShort(teamName: string): string {
  return resolveTeamRoster(teamName).short;
}

export function getTeamAccent(teamName: string): string {
  return resolveTeamRoster(teamName).accentHex;
}

export function getTeamSquadNames(teamName: string): string[] {
  return resolveTeamRoster(teamName).players.map((p) => p.name);
}

export function getTeamBowlers(teamName: string): string[] {
  return [...resolveTeamRoster(teamName).bowlers];
}
