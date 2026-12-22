import crypto from 'node:crypto';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';
import {
  CHAT_RATE_LIMIT_MAX,
  CHAT_RATE_LIMIT_WINDOW_MS,
  DATA_DIR,
  DATA_FILE,
  MAX_OVERS_PER_INNINGS,
} from './config';
import {
  buildMatchContext,
  isPredictionLocked,
  scorePrediction,
} from '../src/shared/cricket';
import { getTeamBowlers, getTeamSquadNames } from '../src/shared/teams';
import {
  createInitialTournament,
  formatMatchTitle,
  type TournamentState,
} from '../src/shared/tournament';
import type {
  BallRecord,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchContext,
  MatchListItem,
  MatchStatus,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
  UserRole,
} from '../src/shared/types';

export interface StoredUser {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface StoredMatch {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  status: MatchStatus;
  currentInnings: number;
  maxOvers: number;
  loopCount: number;
  createdAt: string;
  // Simulator crease tracking
  striker: string | null;
  nonStriker: string | null;
  bowler: string | null;
  nextBatterIdx: number;
  lastBowlerIdx: number;
}

export interface StoredPrediction {
  id: string;
  matchId: string;
  userId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  pointsAwarded: number | null;
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  createdAt: string;
}

export interface StoredPushSubscription {
  id: string;
  userId: string | null;
  endpoint: string;
  p256dh: string;
  auth: string;
  createdAt: string;
}

interface DatabaseSchema {
  users: StoredUser[];
  matches: StoredMatch[];
  balls: BallRecord[];
  predictions: StoredPrediction[];
  chatMessages: ChatMessage[];
  inningsSummaries: Array<{ matchId: string; innings: number; highlights: string[]; createdAt: string }>;
  pushSubscriptions: StoredPushSubscription[];
  tournamentState?: TournamentState;
  counters: {
    chatId: number;
  };
}

export const TEAM_A_SQUAD = getTeamSquadNames('India');
export const TEAM_B_SQUAD = getTeamSquadNames('Australia');
export const TEAM_A_BOWLERS = getTeamBowlers('India');
export const TEAM_B_BOWLERS = getTeamBowlers('Australia');

export class ConflictError extends Error {
  statusCode = 409;
}

export class BadRequestError extends Error {
  statusCode = 400;
}

export class NotFoundError extends Error {
  statusCode = 404;
}

export class DataStore {
  private data: DatabaseSchema;
  private saveTimer: NodeJS.Timeout | null = null;
  // Sliding-window timestamps per userId for strict 5 msgs / 10s rate limit
  private chatRateWindows = new Map<string, number[]>();
  private simulatorRunning = true;

  constructor() {
    this.data = this.load();
    this.seedDefaults();
  }

  private load(): DatabaseSchema {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.matches)) {
          return {
            users: parsed.users,
            matches: parsed.matches,
            balls: Array.isArray(parsed.balls) ? parsed.balls : [],
            predictions: Array.isArray(parsed.predictions) ? parsed.predictions : [],
            chatMessages: Array.isArray(parsed.chatMessages) ? parsed.chatMessages : [],
            inningsSummaries: Array.isArray(parsed.inningsSummaries) ? parsed.inningsSummaries : [],
            pushSubscriptions: Array.isArray(parsed.pushSubscriptions) ? parsed.pushSubscriptions : [],
            tournamentState: parsed.tournamentState,
            counters: parsed.counters ?? { chatId: 1 },
          };
        }
      }
    } catch {
      // Recover cleanly with fresh store if file is unreadable
    }
    return {
      users: [],
      matches: [],
      balls: [],
      predictions: [],
      chatMessages: [],
      inningsSummaries: [],
      pushSubscriptions: [],
      counters: { chatId: 1 },
    };
  }

  private schedulePersist(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flushPersist();
    }, 150);
  }

  flushPersist(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(DATA_FILE, JSON.stringify(this.data), 'utf-8');
    } catch {
      // Non-fatal in ephemeral containers
    }
  }

  private seedDefaults(): void {
    if (!this.data.tournamentState) {
      this.data.tournamentState = createInitialTournament(1);
    }

    // Seed demo match from current tournament fixture if absent
    if (!this.data.matches.some((m) => m.id === 'demo')) {
      const fix = this.data.tournamentState.fixtures[0];
      const teamA = fix.teamA ?? 'India';
      const teamB = fix.teamB ?? 'Pakistan';
      const squadA = getTeamSquadNames(teamA);
      const bowlersB = getTeamBowlers(teamB);
      this.data.matches.push({
        id: 'demo',
        title: formatMatchTitle(this.data.tournamentState, fix),
        teamA,
        teamB,
        status: 'live',
        currentInnings: 1,
        maxOvers: MAX_OVERS_PER_INNINGS,
        loopCount: 1,
        createdAt: new Date().toISOString(),
        striker: squadA[0],
        nonStriker: squadA[1],
        bowler: bowlersB[0],
        nextBatterIdx: 2,
        lastBowlerIdx: 0,
      });
    }

    // Ensure maxOvers stays synced with config for demo match
    const demo = this.data.matches.find((m) => m.id === 'demo');
    if (demo) {
      demo.maxOvers = MAX_OVERS_PER_INNINGS;
    }

    this.schedulePersist();
  }

  getTournament(): TournamentState {
    if (!this.data.tournamentState) {
      this.data.tournamentState = createInitialTournament(1);
      this.schedulePersist();
    }
    return this.data.tournamentState;
  }

  saveTournament(state: TournamentState): TournamentState {
    this.data.tournamentState = state;
    this.schedulePersist();
    return state;
  }

  setSimulatorRunning(running: boolean): void {
    this.simulatorRunning = running;
  }

  isSimulatorRunning(): boolean {
    return this.simulatorRunning;
  }

  // ---- Users & Auth ----

  toPublicUser(user: StoredUser): PublicUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };
  }

  findUserByEmail(email: string): StoredUser | undefined {
    const normalized = email.trim().toLowerCase();
    return this.data.users.find((u) => u.email === normalized);
  }

  findUserById(id: string): StoredUser | undefined {
    return this.data.users.find((u) => u.id === id);
  }

  createFanUser(email: string, passwordHash: string, name: string): StoredUser {
    const normalized = email.trim().toLowerCase();
    if (this.data.users.some((u) => u.email === normalized)) {
      throw new ConflictError('An account with that email already exists.');
    }
    const user: StoredUser = {
      id: crypto.randomUUID(),
      email: normalized,
      passwordHash,
      name: name.trim(),
      // Strictly enforce default 'fan' role on signup
      role: 'fan',
      createdAt: new Date().toISOString(),
    };
    this.data.users.push(user);
    this.schedulePersist();
    return user;
  }

  // ---- Matches & Balls ----

  getMatch(matchId: string): StoredMatch | undefined {
    return this.data.matches.find((m) => m.id === matchId);
  }

  updateMatch(matchId: string, patch: Partial<StoredMatch>): StoredMatch {
    const match = this.getMatch(matchId);
    if (!match) throw new NotFoundError(`Match '${matchId}' not found.`);
    Object.assign(match, patch);
    this.schedulePersist();
    return match;
  }

  getBalls(matchId: string, since = 0): BallRecord[] {
    const safeSince = Number.isFinite(since) ? since : 0;
    return this.data.balls
      .filter((b) => b.matchId === matchId && b.seq > safeSince)
      .sort((a, b) => a.seq - b.seq);
  }

  getAllBallsForMatch(matchId: string): BallRecord[] {
    return this.data.balls
      .filter((b) => b.matchId === matchId)
      .sort((a, b) => a.seq - b.seq);
  }

  getLastSeq(matchId: string): number {
    const balls = this.getAllBallsForMatch(matchId);
    return balls.length > 0 ? balls[balls.length - 1].seq : 0;
  }

  insertBall(ball: BallRecord): BallRecord {
    // Enforce UNIQUE(match_id, seq)
    if (this.data.balls.some((b) => b.matchId === ball.matchId && b.seq === ball.seq)) {
      throw new ConflictError(`Duplicate sequence ${ball.seq} for match ${ball.matchId}`);
    }
    this.data.balls.push(ball);
    this.schedulePersist();
    return ball;
  }

  updateBallCommentary(matchId: string, seq: number, commentary: string): BallRecord | null {
    const ball = this.data.balls.find((b) => b.matchId === matchId && b.seq === seq);
    if (!ball) return null;
    ball.commentary = commentary;
    this.schedulePersist();
    return ball;
  }

  getMatchContext(matchId: string, targetInnings?: number): MatchContext | null {
    const match = this.getMatch(matchId);
    if (!match) return null;
    const balls = this.getAllBallsForMatch(matchId);
    return buildMatchContext({
      matchId: match.id,
      title: match.title,
      teamA: match.teamA,
      teamB: match.teamB,
      status: match.status,
      currentInnings: match.currentInnings,
      maxOvers: match.maxOvers,
      balls,
      activeStrikerName: match.striker,
      activeNonStrikerName: match.nonStriker,
      activeBowlerName: match.bowler,
      targetInnings,
    });
  }

  getInningsSummaries(matchId: string): InningsSummary[] {
    return this.data.inningsSummaries
      .filter((s) => s.matchId === matchId)
      .sort((a, b) => a.innings - b.innings)
      .map(({ innings, highlights, createdAt }) => ({ innings, highlights, createdAt }));
  }

  saveInningsSummary(matchId: string, innings: number, highlights: string[]): InningsSummary {
    const existingIdx = this.data.inningsSummaries.findIndex(
      (s) => s.matchId === matchId && s.innings === innings
    );
    const entry = {
      matchId,
      innings,
      highlights: highlights.slice(0, 3),
      createdAt: new Date().toISOString(),
    };
    if (existingIdx >= 0) {
      this.data.inningsSummaries[existingIdx] = entry;
    } else {
      this.data.inningsSummaries.push(entry);
    }
    this.schedulePersist();
    return { innings: entry.innings, highlights: entry.highlights, createdAt: entry.createdAt };
  }

  listMatches(): MatchListItem[] {
    return this.data.matches.map((match) => {
      const ctx = this.getMatchContext(match.id)!;
      return {
        id: match.id,
        title: match.title,
        teamA: match.teamA,
        teamB: match.teamB,
        status: match.status,
        currentInnings: match.currentInnings,
        maxOvers: match.maxOvers,
        loopCount: match.loopCount,
        runs: ctx.scoreboard.runs,
        wickets: ctx.scoreboard.wickets,
        overs: ctx.scoreboard.overs,
        runRate: ctx.scoreboard.runRate,
        scoreboard: ctx.scoreboard,
        innings1Score: ctx.innings1Score,
        simulatorRunning: this.simulatorRunning,
        lastSeq: this.getLastSeq(match.id),
        inningsSummaries: this.getInningsSummaries(match.id),
        recentBalls: ctx.recentBalls.slice(-8),
        currentStriker: ctx.currentStriker,
        currentNonStriker: ctx.currentNonStriker,
        currentBowler: ctx.currentBowler,
        resultText: ctx.resultText,
      };
    });
  }

  // ---- Predictions & Leaderboard ----

  createPrediction(params: {
    matchId: string;
    userId: string;
    innings: number;
    over: number;
    bucket: PredictionBucket;
  }): PredictionRecord {
    const match = this.getMatch(params.matchId);
    if (!match) throw new NotFoundError(`Match '${params.matchId}' not found.`);

    const balls = this.getAllBallsForMatch(params.matchId);
    const lock = isPredictionLocked({
      targetInnings: params.innings,
      targetOver: params.over,
      currentInnings: match.currentInnings,
      maxOvers: match.maxOvers,
      balls,
    });
    if (lock.locked) {
      throw new ConflictError(lock.reason || 'Prediction window for this over is locked.');
    }

    const dup = this.data.predictions.some(
      (p) =>
        p.matchId === params.matchId &&
        p.userId === params.userId &&
        p.innings === params.innings &&
        p.over === params.over
    );
    if (dup) {
      throw new ConflictError('You have already submitted a prediction for this over.');
    }

    const stored: StoredPrediction = {
      id: crypto.randomUUID(),
      matchId: params.matchId,
      userId: params.userId,
      innings: params.innings,
      over: params.over,
      bucket: params.bucket,
      pointsAwarded: null,
      actualRuns: null,
      actualBucket: null,
      createdAt: new Date().toISOString(),
    };
    this.data.predictions.push(stored);
    this.schedulePersist();
    return this.toPredictionRecord(stored);
  }

  private toPredictionRecord(p: StoredPrediction): PredictionRecord {
    const user = this.findUserById(p.userId);
    return {
      id: p.id,
      matchId: p.matchId,
      userId: p.userId,
      userName: user?.name ?? 'Fan',
      innings: p.innings,
      over: p.over,
      bucket: p.bucket,
      pointsAwarded: p.pointsAwarded,
      actualRuns: p.actualRuns,
      actualBucket: p.actualBucket,
      createdAt: p.createdAt,
    };
  }

  getUserPredictions(matchId: string, userId: string): PredictionRecord[] {
    return this.data.predictions
      .filter((p) => p.matchId === matchId && p.userId === userId)
      .sort((a, b) => a.innings - b.innings || a.over - b.over)
      .map((p) => this.toPredictionRecord(p));
  }

  /**
   * Atomically scores every unscored prediction for (matchId, innings, over).
   */
  scoreOverPredictions(matchId: string, innings: number, over: number): { scoredCount: number; leaderboard: LeaderboardEntry[] } {
    const runsByOver = new Map<string, number>();
    for (const b of this.data.balls) {
      if (b.matchId !== matchId) continue;
      const key = `${b.innings}:${b.over}`;
      runsByOver.set(key, (runsByOver.get(key) ?? 0) + b.totalRuns);
    }
    let scoredCount = 0;

    for (const p of this.data.predictions) {
      const isDue = p.innings < innings || (p.innings === innings && p.over <= over);
      if (p.matchId === matchId && isDue && p.pointsAwarded === null) {
        const key = `${p.innings}:${p.over}`;
        const overRuns = runsByOver.get(key) ?? 0;
        const result = scorePrediction(p.bucket, overRuns);
        p.pointsAwarded = result.points;
        p.actualRuns = overRuns;
        p.actualBucket = result.actualBucket;
        scoredCount += 1;
      }
    }

    if (scoredCount > 0) {
      this.schedulePersist();
    }

    return { scoredCount, leaderboard: this.getLeaderboard(matchId) };
  }

  getLeaderboard(matchId: string): LeaderboardEntry[] {
    const agg = new Map<
      string,
      { userId: string; userName: string; totalPoints: number; correct: number; adjacent: number; total: number }
    >();

    for (const p of this.data.predictions) {
      if (p.matchId !== matchId) continue;
      let entry = agg.get(p.userId);
      if (!entry) {
        const user = this.findUserById(p.userId);
        entry = {
          userId: p.userId,
          userName: user?.name ?? 'Fan',
          totalPoints: 0,
          correct: 0,
          adjacent: 0,
          total: 0,
        };
        agg.set(p.userId, entry);
      }
      entry.total += 1;
      if (p.pointsAwarded !== null) {
        entry.totalPoints += p.pointsAwarded;
        if (p.pointsAwarded === 10) entry.correct += 1;
        else if (p.pointsAwarded === 3) entry.adjacent += 1;
      }
    }

    return [...agg.values()]
      .sort(
        (a, b) =>
          b.totalPoints - a.totalPoints ||
          b.correct - a.correct ||
          a.userName.localeCompare(b.userName)
      )
      .map((entry, idx) => ({
        rank: idx + 1,
        userId: entry.userId,
        userName: entry.userName,
        totalPoints: entry.totalPoints,
        correctPredictions: entry.correct,
        adjacentPredictions: entry.adjacent,
        totalPredictions: entry.total,
      }));
  }

  // ---- Chat & Rate Limiting ----

  checkChatRateLimit(userId: string): { allowed: boolean; retryAfterSeconds: number } {
    const now = Date.now();
    const cutoff = now - CHAT_RATE_LIMIT_WINDOW_MS;
    const timestamps = (this.chatRateWindows.get(userId) ?? []).filter((ts) => ts > cutoff);
    if (timestamps.length >= CHAT_RATE_LIMIT_MAX) {
      const oldest = timestamps[0];
      const retryMs = Math.max(250, CHAT_RATE_LIMIT_WINDOW_MS - (now - oldest));
      this.chatRateWindows.set(userId, timestamps);
      return { allowed: false, retryAfterSeconds: Math.ceil(retryMs / 1000) };
    }
    timestamps.push(now);
    this.chatRateWindows.set(userId, timestamps);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  getChatMessages(matchId: string, limit = 50): ChatMessage[] {
    const safeLimit = Math.min(200, Math.max(1, limit));
    return this.data.chatMessages
      .filter((m) => m.matchId === matchId)
      .slice(-safeLimit);
  }

  insertChatMessage(matchId: string, userId: string, userName: string, text: string): ChatMessage {
    const message: ChatMessage = {
      id: this.data.counters.chatId++,
      matchId,
      userId,
      userName,
      text: text.trim(),
      createdAt: new Date().toISOString(),
    };
    this.data.chatMessages.push(message);
    // Keep capped in demo mode to avoid unbounded growth
    if (this.data.chatMessages.length > 500) {
      this.data.chatMessages = this.data.chatMessages.slice(-500);
    }
    this.schedulePersist();
    return message;
  }

  // ---- Push Subscriptions ----

  savePushSubscription(params: {
    userId: string | null;
    endpoint: string;
    p256dh: string;
    auth: string;
  }): StoredPushSubscription {
    const existing = this.data.pushSubscriptions.find((s) => s.endpoint === params.endpoint);
    if (existing) {
      existing.userId = params.userId;
      existing.p256dh = params.p256dh;
      existing.auth = params.auth;
      this.schedulePersist();
      return existing;
    }
    const created: StoredPushSubscription = {
      id: crypto.randomUUID(),
      userId: params.userId,
      endpoint: params.endpoint,
      p256dh: params.p256dh,
      auth: params.auth,
      createdAt: new Date().toISOString(),
    };
    this.data.pushSubscriptions.push(created);
    this.schedulePersist();
    return created;
  }

  getPushSubscriptionsCount(): number {
    return this.data.pushSubscriptions.length;
  }

  // ---- Atomic Demo Reset ----

  resetMatch(
    matchId: string,
    opts?: { onlyIfCompleted?: boolean; title?: string; teamA?: string; teamB?: string }
  ): { match: StoredMatch; didReset: boolean } {
    const match = this.getMatch(matchId);
    if (!match) throw new NotFoundError(`Match '${matchId}' not found.`);

    if (opts?.onlyIfCompleted && match.status !== 'completed') {
      return { match, didReset: false };
    }

    this.data.balls = this.data.balls.filter((b) => b.matchId !== matchId);
    this.data.predictions = this.data.predictions.filter((p) => p.matchId !== matchId);
    this.data.chatMessages = this.data.chatMessages.filter((m) => m.matchId !== matchId);
    this.data.inningsSummaries = this.data.inningsSummaries.filter((s) => s.matchId !== matchId);

    const nextTeamA = opts?.teamA ?? match.teamA;
    const nextTeamB = opts?.teamB ?? match.teamB;
    const squadA = getTeamSquadNames(nextTeamA);
    const bowlersB = getTeamBowlers(nextTeamB);

    match.title = opts?.title ?? match.title;
    match.teamA = nextTeamA;
    match.teamB = nextTeamB;
    match.status = 'live';
    match.currentInnings = 1;
    match.loopCount += 1;
    match.striker = squadA[0];
    match.nonStriker = squadA[1];
    match.bowler = bowlersB[0];
    match.nextBatterIdx = 2;
    match.lastBowlerIdx = 0;

    this.flushPersist();
    return { match, didReset: true };
  }
}

export const store = new DataStore();
