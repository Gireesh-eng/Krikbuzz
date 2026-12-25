export type UserRole = 'fan' | 'admin';

export type PredictionBucket = '0-5' | '6-10' | '11+';

export type ExtraType = 'wide' | 'no-ball' | 'bye' | 'leg-bye' | null;

export type MatchStatus = 'live' | 'innings_break' | 'completed' | 'paused';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface ScoreboardSnapshot {
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  requiredRunRate: number | null;
  runsNeeded: number | null;
  ballsRemaining: number | null;
  battingTeam: string;
  bowlingTeam: string;
}

export interface BallRecord {
  seq: number;
  matchId: string;
  innings: number;
  /** 1-indexed over number (Over 1, Over 2, ... Over 5) */
  over: number;
  /** Ball index within the over (1..6 for legal balls; extra deliveries retain current next ball number) */
  ballInOver: number;
  isLegal: boolean;
  runsBatter: number;
  runsExtras: number;
  extraType: ExtraType;
  totalRuns: number;
  isWicket: boolean;
  wicketType: string | null;
  batter: string;
  bowler: string;
  commentary: string;
  scoreboard: ScoreboardSnapshot;
  createdAt: string;
}

export interface BatterStats {
  name: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string | null;
  isStriker?: boolean;
  isAtCrease?: boolean;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runsConceded: number;
  wickets: number;
  economy: number;
  isCurrent?: boolean;
}

export interface FallOfWicket {
  wicketNumber: number;
  runs: number;
  overs: string;
  batter: string;
  bowler: string;
  wicketType: string;
}

export interface OverRunSummary {
  innings: number;
  over: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  isComplete: boolean;
  balls: string[];
}

export interface InningsSummary {
  innings: number;
  highlights: string[];
  createdAt: string;
}

export interface MatchContext {
  matchId: string;
  title: string;
  teamA: string;
  teamB: string;
  status: MatchStatus;
  maxOvers: number;
  scoreboard: ScoreboardSnapshot;
  innings1Score: { runs: number; wickets: number; overs: string; runRate: number } | null;
  battingStats: BatterStats[];
  bowlingStats: BowlerStats[];
  recentBalls: BallRecord[];
  fallOfWickets: FallOfWicket[];
  overByOverRuns: OverRunSummary[];
  currentStriker: BatterStats | null;
  currentNonStriker: BatterStats | null;
  currentBowler: BowlerStats | null;
  resultText: string | null;
}

export interface MatchListItem {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  status: MatchStatus;
  currentInnings: number;
  maxOvers: number;
  loopCount: number;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  scoreboard: ScoreboardSnapshot;
  innings1Score: { runs: number; wickets: number; overs: string; runRate: number } | null;
  simulatorRunning: boolean;
  lastSeq: number;
  inningsSummaries: InningsSummary[];
  recentBalls: BallRecord[];
  currentStriker: BatterStats | null;
  currentNonStriker: BatterStats | null;
  currentBowler: BowlerStats | null;
  resultText: string | null;
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  userId: string;
  userName?: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  pointsAwarded: number | null;
  actualRuns?: number | null;
  actualBucket?: PredictionBucket | null;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  userName: string;
  totalPoints: number;
  correctPredictions: number;
  adjacentPredictions: number;
  totalPredictions: number;
}

export interface ChatMessage {
  id: number;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
  kind?: 'message' | 'system';
}

export type WsServerEvent =
  | {
      type: 'ball';
      seq: number;
      matchId: string;
      ball: BallRecord;
      scoreboard: ScoreboardSnapshot;
      context?: MatchContext;
    }
  | {
      type: 'commentary_update';
      seq: number;
      matchId: string;
      commentary: string;
    }
  | {
      type: 'chat';
      matchId: string;
      message: ChatMessage;
    }
  | {
      type: 'leaderboard_update';
      matchId: string;
      over: number;
      innings: number;
      leaderboard: LeaderboardEntry[];
    }
  | {
      type: 'innings_summary';
      matchId: string;
      innings: number;
      highlights: string[];
      createdAt: string;
    }
  | {
      type: 'match_status';
      matchId: string;
      status: MatchStatus;
      simulatorRunning: boolean;
      resultText: string | null;
    }
  | {
      type: 'match_reset';
      matchId: string;
      loopCount: number;
      title?: string;
      teamA?: string;
      teamB?: string;
    }
  | {
      type: 'tournament_update';
      matchId: string;
      tournament: import('./tournament').TournamentState;
    };
