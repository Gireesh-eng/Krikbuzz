import type {
  BallRecord,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchContext,
  MatchListItem,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
} from '../src/shared/types';
import type { TournamentState } from '../src/shared/tournament';
import { PostgresStore } from './pg-store';
import { pubsub } from './pubsub';
import {
  store as jsonStore,
  type StoredMatch,
  type StoredPushSubscription,
  type StoredUser,
} from './store';

export interface DbAdapter {
  readonly mode: 'postgres' | 'json';
  init(): Promise<void>;
  setSimulatorRunning(running: boolean): void;
  isSimulatorRunning(): boolean;
  toPublicUser(user: StoredUser): PublicUser;
  findUserByEmail(email: string): Promise<StoredUser | undefined>;
  findUserById(id: string): Promise<StoredUser | undefined>;
  createFanUser(email: string, passwordHash: string, name: string): Promise<StoredUser>;
  getMatch(matchId: string): Promise<StoredMatch | undefined>;
  updateMatch(matchId: string, patch: Partial<StoredMatch>, knownMatch?: StoredMatch): Promise<StoredMatch>;
  getBalls(matchId: string, since?: number): Promise<BallRecord[]>;
  getAllBallsForMatch(matchId: string, knownMatch?: StoredMatch): Promise<BallRecord[]>;
  getLastSeq(matchId: string): Promise<number>;
  insertBall(ball: BallRecord): Promise<BallRecord>;
  updateBallCommentary(matchId: string, seq: number, commentary: string): Promise<void>;
  getMatchContext(matchId: string, targetInnings?: number): Promise<MatchContext | null>;
  getInningsSummaries(matchId: string): Promise<InningsSummary[]>;
  saveInningsSummary(matchId: string, innings: number, highlights: string[]): Promise<InningsSummary>;
  listMatches(): Promise<MatchListItem[]>;
  createPrediction(params: {
    matchId: string;
    userId: string;
    innings: number;
    over: number;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord>;
  getUserPredictions(matchId: string, userId: string): Promise<PredictionRecord[]>;
  scoreOverPredictions(matchId: string, innings: number, over: number): Promise<{ scoredCount: number; leaderboard: LeaderboardEntry[] }>;
  getLeaderboard(matchId: string): Promise<LeaderboardEntry[]>;
  checkChatRateLimit(userId: string): Promise<{ allowed: boolean; retryAfterSeconds: number }>;
  getChatMessages(matchId: string, limit?: number): Promise<ChatMessage[]>;
  insertChatMessage(matchId: string, userId: string, userName: string, text: string): Promise<ChatMessage>;
  savePushSubscription(params: {
    userId: string | null;
    endpoint: string;
    p256dh: string;
    auth: string;
  }): Promise<StoredPushSubscription>;
  getPushSubscriptionsCount(): Promise<number>;
  getTournament(): Promise<TournamentState>;
  saveTournament(state: TournamentState): Promise<TournamentState>;
  resetMatch(
    matchId: string,
    opts?: { onlyIfCompleted?: boolean; title?: string; teamA?: string; teamB?: string }
  ): Promise<{ match: StoredMatch; didReset: boolean }>;
  flushPersist(): Promise<void>;
  close(): Promise<void>;
}

function createJsonAdapter(): DbAdapter {
  return {
    mode: 'json',
    async init() {
      console.log('[db] DATABASE_URL unset — using local JSON file store (.data/krikbuzz-db.json).');
    },
    setSimulatorRunning: (r) => jsonStore.setSimulatorRunning(r),
    isSimulatorRunning: () => jsonStore.isSimulatorRunning(),
    toPublicUser: (u) => jsonStore.toPublicUser(u),
    findUserByEmail: async (e) => jsonStore.findUserByEmail(e),
    findUserById: async (id) => jsonStore.findUserById(id),
    createFanUser: async (e, h, n) => jsonStore.createFanUser(e, h, n),
    getMatch: async (id) => jsonStore.getMatch(id),
    updateMatch: async (id, p) => jsonStore.updateMatch(id, p),
    getBalls: async (id, since = 0) => jsonStore.getBalls(id, since),
    getAllBallsForMatch: async (id) => jsonStore.getAllBallsForMatch(id),
    getLastSeq: async (id) => jsonStore.getLastSeq(id),
    insertBall: async (b) => jsonStore.insertBall(b),
    updateBallCommentary: async (id, seq, c) => {
      jsonStore.updateBallCommentary(id, seq, c);
    },
    getMatchContext: async (id, inn) => jsonStore.getMatchContext(id, inn),
    getInningsSummaries: async (id) => jsonStore.getInningsSummaries(id),
    saveInningsSummary: async (id, inn, h) => jsonStore.saveInningsSummary(id, inn, h),
    listMatches: async () => jsonStore.listMatches(),
    createPrediction: async (p) => jsonStore.createPrediction(p),
    getUserPredictions: async (m, u) => jsonStore.getUserPredictions(m, u),
    scoreOverPredictions: async (m, i, o) => jsonStore.scoreOverPredictions(m, i, o),
    getLeaderboard: async (m) => jsonStore.getLeaderboard(m),
    checkChatRateLimit: async (userId) => {
      const redisRes = await pubsub.checkChatRateLimitRedis(userId);
      if (redisRes) return redisRes;
      return jsonStore.checkChatRateLimit(userId);
    },
    getChatMessages: async (m, l) => jsonStore.getChatMessages(m, l),
    insertChatMessage: async (m, u, n, t) => jsonStore.insertChatMessage(m, u, n, t),
    savePushSubscription: async (p) => jsonStore.savePushSubscription(p),
    getPushSubscriptionsCount: async () => jsonStore.getPushSubscriptionsCount(),
    getTournament: async () => jsonStore.getTournament(),
    saveTournament: async (s) => jsonStore.saveTournament(s),
    resetMatch: async (m, opts) => jsonStore.resetMatch(m, opts),
    flushPersist: async () => jsonStore.flushPersist(),
    close: async () => jsonStore.flushPersist(),
  };
}

function createPgAdapter(pg: PostgresStore): DbAdapter {
  return {
    mode: 'postgres',
    init: () => pg.init(),
    setSimulatorRunning: (r) => pg.setSimulatorRunning(r),
    isSimulatorRunning: () => pg.isSimulatorRunning(),
    toPublicUser: (u) => pg.toPublicUser(u),
    findUserByEmail: (e) => pg.findUserByEmail(e),
    findUserById: (id) => pg.findUserById(id),
    createFanUser: (e, h, n) => pg.createFanUser(e, h, n),
    getMatch: (id) => pg.getMatch(id),
    updateMatch: (id, p, known) => pg.updateMatch(id, p, known),
    getBalls: (id, since = 0) => pg.getBalls(id, since),
    getAllBallsForMatch: (id, known) => pg.getAllBallsForMatch(id, known),
    getLastSeq: (id) => pg.getLastSeq(id),
    insertBall: (b) => pg.insertBall(b),
    updateBallCommentary: (id, seq, c) => pg.updateBallCommentary(id, seq, c),
    getMatchContext: (id, inn) => pg.getMatchContext(id, inn),
    getInningsSummaries: (id) => pg.getInningsSummaries(id),
    saveInningsSummary: (id, inn, h) => pg.saveInningsSummary(id, inn, h),
    listMatches: () => pg.listMatches(),
    createPrediction: (p) => pg.createPrediction(p),
    getUserPredictions: (m, u) => pg.getUserPredictions(m, u),
    scoreOverPredictions: (m, i, o) => pg.scoreOverPredictions(m, i, o),
    getLeaderboard: (m) => pg.getLeaderboard(m),
    checkChatRateLimit: async (userId) => {
      const redisRes = await pubsub.checkChatRateLimitRedis(userId);
      if (redisRes) return redisRes;
      return jsonStore.checkChatRateLimit(userId);
    },
    getChatMessages: (m, l) => pg.getChatMessages(m, l),
    insertChatMessage: (m, u, n, t) => pg.insertChatMessage(m, u, n, t),
    savePushSubscription: (p) => pg.savePushSubscription(p),
    getPushSubscriptionsCount: () => pg.getPushSubscriptionsCount(),
    getTournament: () => pg.getTournament(),
    saveTournament: (s) => pg.saveTournament(s),
    resetMatch: (m, opts) => pg.resetMatch(m, opts),
    flushPersist: () => pg.flushPersist(),
    close: () => pg.close(),
  };
}

let activeDb: DbAdapter = createJsonAdapter();

/**
 * Initializes the database adapter strictly:
 * - If DATABASE_URL is set: connects to Postgres (with SSL for remote hosts), runs migrations & seeds.
 *   If connection fails, throws immediately with a clear error — NEVER silently falls back to JSON.
 * - Only if DATABASE_URL is unset: uses local JSON file storage (.data/krikbuzz-db.json).
 */
export async function initDatabase(): Promise<DbAdapter> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    const pgStore = new PostgresStore(databaseUrl);
    await pgStore.init(); // Throws clearly on failure — no silent fallback!
    activeDb = createPgAdapter(pgStore);
    return activeDb;
  }

  activeDb = createJsonAdapter();
  await activeDb.init();
  return activeDb;
}

export function getDb(): DbAdapter {
  return activeDb;
}
