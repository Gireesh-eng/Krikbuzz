import dns from 'node:dns';
import bcrypt from 'bcryptjs';
import { Pool, type PoolConfig } from 'pg';
import {
  buildMatchContext,
  computeInningsScoreboard,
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
  ExtraType,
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
import { MAX_OVERS_PER_INNINGS } from './config';
import {
  ConflictError,
  NotFoundError,
  type StoredMatch,
  type StoredPushSubscription,
  type StoredUser,
} from './store';

try {
  dns.setDefaultResultOrder('ipv4first');
} catch {
  // Ignore on runtimes that do not support setDefaultResultOrder
}

function sanitizePgTarget(rawUrl: string): string {
  const cleaned = rawUrl.trim().replace(/^["']|["']$/g, '');
  try {
    const parsed = new URL(cleaned);
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return '<invalid-DATABASE_URL>';
  }
}

function getPgErrorHint(code: string | undefined, message: string): string {
  const msg = message.toLowerCase();
  if (code === 'ENETUNREACH' || code === 'EHOSTUNREACH' || msg.includes('enetunreach')) {
    return ' Hint: Supabase direct hosts (db.<ref>.supabase.co:5432) are often IPv6-only. Use the Supabase Transaction Pooler URI (aws-0-<region>.pooler.supabase.com:6543).';
  }
  if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT') {
    return ' Hint: Verify host/port and firewall/network rules. For Supabase, try the Transaction Pooler URI on port 6543.';
  }
  if (code === 'ENOTFOUND') {
    return ' Hint: Hostname could not be resolved. Double-check the DATABASE_URL host in Secrets.';
  }
  if (code === '28P01' || msg.includes('password authentication failed')) {
    return ' Hint: Database password rejected. Confirm your Supabase DB password and URL-encode special characters.';
  }
  if (code === '42501') {
    return ' Hint: Insufficient database privileges for schema creation/migration.';
  }
  if (msg.includes('invalid url') || msg.includes('cannot parse') || code === 'ERR_INVALID_URL') {
    return ' Hint: DATABASE_URL is malformed. URL-encode special characters (such as @, #, ?, :, /) in the password.';
  }
  if (msg.includes('self signed certificate') || msg.includes('certificate')) {
    return ' Hint: TLS certificate verification issue — remove conflicting sslmode query params from DATABASE_URL.';
  }
  return '';
}

function buildPoolConfig(rawUrl: string): { config: PoolConfig; target: string; sslEnabled: boolean } {
  let target = '<invalid-DATABASE_URL>';
  let sslEnabled = false;
  let connectionString = rawUrl.trim().replace(/^["']|["']$/g, '');

  try {
    const parsed = new URL(connectionString);
    target = `${parsed.host}${parsed.pathname}`;
    const host = parsed.hostname.toLowerCase();
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === 'postgres';
    const hasSslMode = parsed.searchParams.has('sslmode');
    if (!isLocal || hasSslMode) {
      sslEnabled = true;
      // Remove sslmode from URL so pg honors our explicit rejectUnauthorized: false config for Supabase poolers
      parsed.searchParams.delete('sslmode');
      connectionString = parsed.toString();
    }
  } catch {
    throw new Error(
      `Invalid DATABASE_URL format (${target}).${getPgErrorHint('ERR_INVALID_URL', 'Invalid URL')}`
    );
  }

  const config: PoolConfig = {
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ...(sslEnabled ? { ssl: { rejectUnauthorized: false } } : {}),
  };

  return { config, target, sslEnabled };
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505';
}

interface MatchRow {
  id: string;
  title: string;
  team_a: string;
  team_b: string;
  status: string;
  current_innings: number;
  max_overs: number;
  loop_count: number;
  striker: string | null;
  non_striker: string | null;
  bowler: string | null;
  next_batter_idx: number;
  last_bowler_idx: number;
  created_at: Date | string;
}

interface BallRow {
  seq: number;
  match_id: string;
  innings: number;
  over_num: number;
  ball_in_over: number;
  is_legal: boolean;
  runs_batter: number;
  runs_extras: number;
  extra_type: ExtraType;
  is_wicket: boolean;
  wicket_type: string | null;
  batter: string;
  bowler: string;
  commentary: string;
  created_at: Date | string;
}

interface PredictionRow {
  id: string;
  match_id: string;
  user_id: string;
  user_name?: string;
  innings: number;
  over_num: number;
  bucket: PredictionBucket;
  points_awarded: number | null;
  actual_runs: number | null;
  actual_bucket: PredictionBucket | null;
  created_at: Date | string;
}

export class PostgresStore {
  private pool: Pool;
  private target: string;
  private sslEnabled: boolean;
  private simulatorRunning = true;

  constructor(databaseUrl: string) {
    const built = buildPoolConfig(databaseUrl);
    this.pool = new Pool(built.config);
    this.target = built.target;
    this.sslEnabled = built.sslEnabled;

    this.pool.on('error', (err) => {
      console.error(`[postgres] idle pool error (${this.target}):`, err.message);
    });
  }

  getTarget(): string {
    return this.target;
  }

  async init(): Promise<void> {
    console.log(
      `[postgres] Connecting to ${this.target} (SSL: ${this.sslEnabled ? 'enabled, rejectUnauthorized=false' : 'disabled'})...`
    );

    // 1. Verify connectivity first — throws clearly if unreachable
    try {
      await this.pool.query('SELECT 1');
    } catch (err) {
      const code = (err as { code?: string })?.code;
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Failed to connect to Postgres at ${this.target}${code ? ` [${code}]` : ''}: ${message}.${getPgErrorHint(code, message)}`
      );
    }

    // 2. Run idempotent schema + safe ALTER TABLE migrations as single statements (PgBouncer-safe)
    try {
      await this.pool.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[postgres] CREATE EXTENSION pgcrypto skipped (${msg}). Continuing — gen_random_uuid() is built into Postgres 13+.`);
    }

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('fan', 'admin')) DEFAULT 'fan',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        team_a TEXT NOT NULL,
        team_b TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'live',
        current_innings INT NOT NULL DEFAULT 1,
        max_overs INT NOT NULL DEFAULT 5,
        loop_count INT NOT NULL DEFAULT 1,
        striker TEXT,
        non_striker TEXT,
        bowler TEXT,
        next_batter_idx INT NOT NULL DEFAULT 2,
        last_bowler_idx INT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // Add missing columns safely for pre-existing tables (individual statements for Transaction Pooler compatibility)
    await this.pool.query(`ALTER TABLE matches ADD COLUMN IF NOT EXISTS max_overs INT NOT NULL DEFAULT 5`);
    await this.pool.query(`ALTER TABLE matches ADD COLUMN IF NOT EXISTS striker TEXT`);
    await this.pool.query(`ALTER TABLE matches ADD COLUMN IF NOT EXISTS non_striker TEXT`);
    await this.pool.query(`ALTER TABLE matches ADD COLUMN IF NOT EXISTS bowler TEXT`);
    await this.pool.query(`ALTER TABLE matches ADD COLUMN IF NOT EXISTS next_batter_idx INT NOT NULL DEFAULT 2`);
    await this.pool.query(`ALTER TABLE matches ADD COLUMN IF NOT EXISTS last_bowler_idx INT NOT NULL DEFAULT 0`);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS balls (
        id BIGSERIAL PRIMARY KEY,
        match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        seq INT NOT NULL,
        innings INT NOT NULL,
        over_num INT NOT NULL,
        ball_in_over INT NOT NULL,
        is_legal BOOLEAN NOT NULL,
        runs_batter INT NOT NULL DEFAULT 0,
        runs_extras INT NOT NULL DEFAULT 0,
        extra_type TEXT,
        is_wicket BOOLEAN NOT NULL DEFAULT FALSE,
        wicket_type TEXT,
        batter TEXT NOT NULL,
        bowler TEXT NOT NULL,
        commentary TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (match_id, seq)
      )
    `);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls (match_id, seq ASC)`);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS idx_balls_match_innings_over ON balls (match_id, innings, over_num)`);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS predictions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        innings INT NOT NULL,
        over_num INT NOT NULL,
        bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
        points_awarded INT,
        actual_runs INT,
        actual_bucket TEXT CHECK (actual_bucket IS NULL OR actual_bucket IN ('0-5', '6-10', '11+')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (match_id, user_id, innings, over_num)
      )
    `);

    await this.pool.query(`ALTER TABLE predictions ADD COLUMN IF NOT EXISTS actual_runs INT`);
    await this.pool.query(
      `ALTER TABLE predictions ADD COLUMN IF NOT EXISTS actual_bucket TEXT CHECK (actual_bucket IS NULL OR actual_bucket IN ('0-5', '6-10', '11+'))`
    );

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS chat_messages (
        id BIGSERIAL PRIMARY KEY,
        match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        user_name TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS idx_chat_match_created ON chat_messages (match_id, created_at DESC)`);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS innings_summaries (
        id BIGSERIAL PRIMARY KEY,
        match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        innings INT NOT NULL,
        highlights JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (match_id, innings)
      )
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        endpoint TEXT UNIQUE NOT NULL,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS tournament_state (
        id TEXT PRIMARY KEY,
        state JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // 3. Seed single-row tournament_state if missing (one-time upgrade into full tournament mode)
    const tExisting = await this.pool.query<{ state: TournamentState }>(
      `SELECT state FROM tournament_state WHERE id = 'champions-t20' LIMIT 1`
    );
    let initialTournament: TournamentState;
    let firstTimeTournament = false;
    if (tExisting.rows[0]?.state) {
      initialTournament = tExisting.rows[0].state;
    } else {
      firstTimeTournament = true;
      initialTournament = createInitialTournament(1);
      await this.pool.query(
        `INSERT INTO tournament_state (id, state, updated_at)
         VALUES ('champions-t20', $1::jsonb, NOW())
         ON CONFLICT (id) DO NOTHING`,
        [JSON.stringify(initialTournament)]
      );
    }

    const firstFix = initialTournament.fixtures[0];
    const seedTeamA = firstFix.teamA ?? 'India';
    const seedTeamB = firstFix.teamB ?? 'Pakistan';
    const seedSquadA = getTeamSquadNames(seedTeamA);
    const seedBowlersB = getTeamBowlers(seedTeamB);
    const seedTitle = formatMatchTitle(initialTournament, firstFix);

    await this.pool.query(
      `INSERT INTO matches (id, title, team_a, team_b, status, current_innings, max_overs, loop_count, striker, non_striker, bowler, next_batter_idx, last_bowler_idx)
       VALUES ($1, $2, $3, $4, 'live', 1, $5, 1, $6, $7, $8, 2, 0)
       ON CONFLICT (id) DO NOTHING`,
      [
        'demo',
        seedTitle,
        seedTeamA,
        seedTeamB,
        MAX_OVERS_PER_INNINGS,
        seedSquadA[0],
        seedSquadA[1],
        seedBowlersB[0],
      ]
    );

    if (firstTimeTournament) {
      // Align pre-existing India vs Australia demo match to Season 1 Group A Match 1 on first upgrade
      await this.resetMatch('demo', {
        title: seedTitle,
        teamA: seedTeamA,
        teamB: seedTeamB,
      });
    }

    // One-time requested fresh wipe back to Season 1 so every season has full major-event archiving
    const resetMarkerId = 'reset-v2-season1';
    const markerCheck = await this.pool.query(
      `SELECT 1 FROM tournament_state WHERE id = $1 LIMIT 1`,
      [resetMarkerId]
    );
    if (markerCheck.rowCount === 0) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const checkAgain = await client.query(
          `SELECT 1 FROM tournament_state WHERE id = $1 LIMIT 1`,
          [resetMarkerId]
        );
        if (checkAgain.rowCount === 0) {
          const fresh = createInitialTournament(1);
          const f0 = fresh.fixtures[0];
          const tA = f0.teamA ?? 'India';
          const tB = f0.teamB ?? 'Pakistan';
          const freshTitle = formatMatchTitle(fresh, f0);
          const sqA = getTeamSquadNames(tA);
          const bwB = getTeamBowlers(tB);

          await client.query(`DELETE FROM balls`);
          await client.query(`DELETE FROM predictions`);
          await client.query(`DELETE FROM chat_messages`);
          await client.query(`DELETE FROM innings_summaries`);

          await client.query(
            `INSERT INTO tournament_state (id, state, updated_at)
             VALUES ('champions-t20', $1::jsonb, NOW())
             ON CONFLICT (id)
             DO UPDATE SET state = EXCLUDED.state, updated_at = NOW()`,
            [JSON.stringify(fresh)]
          );
          await client.query(
            `UPDATE matches
             SET title = $2,
                 team_a = $3,
                 team_b = $4,
                 status = 'live',
                 current_innings = 1,
                 loop_count = 1,
                 striker = $5,
                 non_striker = $6,
                 bowler = $7,
                 next_batter_idx = 2,
                 last_bowler_idx = 0
             WHERE id = $1`,
            ['demo', freshTitle, tA, tB, sqA[0], sqA[1], bwB[0]]
          );
          await client.query(
            `INSERT INTO tournament_state (id, state, updated_at)
             VALUES ($1, $2::jsonb, NOW())`,
            [resetMarkerId, JSON.stringify({ executedAt: new Date().toISOString(), season: 1 })]
          );
          initialTournament = fresh;
          console.log('[postgres] One-time fresh reset complete: tournament wiped back to Season 1 Match 1 (India vs Pakistan).');
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    if (initialTournament.name !== 'Champions T5 Cup') {
      initialTournament = { ...initialTournament, name: 'Champions T5 Cup' };
      await this.saveTournament(initialTournament);
    }

    console.log(`[postgres] Connected and initialized successfully (${this.target}). Tournament Season ${initialTournament.season} ready.`);
  }

  async getTournament(): Promise<TournamentState> {
    const { rows } = await this.pool.query<{ state: TournamentState }>(
      `SELECT state FROM tournament_state WHERE id = 'champions-t20' LIMIT 1`
    );
    if (rows[0]?.state) return rows[0].state;
    const fresh = createInitialTournament(1);
    return this.saveTournament(fresh);
  }

  async saveTournament(state: TournamentState): Promise<TournamentState> {
    await this.pool.query(
      `INSERT INTO tournament_state (id, state, updated_at)
       VALUES ('champions-t20', $1::jsonb, NOW())
       ON CONFLICT (id)
       DO UPDATE SET state = EXCLUDED.state, updated_at = NOW()`,
      [JSON.stringify(state)]
    );
    return state;
  }

  private mapMatch(row: MatchRow): StoredMatch {
    return {
      id: row.id,
      title: row.title,
      teamA: row.team_a,
      teamB: row.team_b,
      status: row.status as MatchStatus,
      currentInnings: Number(row.current_innings),
      maxOvers: Number(row.max_overs || MAX_OVERS_PER_INNINGS),
      loopCount: Number(row.loop_count),
      createdAt: new Date(row.created_at).toISOString(),
      striker: row.striker,
      nonStriker: row.non_striker,
      bowler: row.bowler,
      nextBatterIdx: Number(row.next_batter_idx ?? 2),
      lastBowlerIdx: Number(row.last_bowler_idx ?? 0),
    };
  }

  private mapBallsWithScoreboards(match: StoredMatch, rows: BallRow[]): BallRecord[] {
    const runningInn1: Array<{ totalRuns: number; isLegal: boolean; isWicket: boolean }> = [];
    const runningInn2: Array<{ totalRuns: number; isLegal: boolean; isWicket: boolean }> = [];
    let inn1TotalRuns = 0;

    return rows.map((r) => {
      const runsBatter = Number(r.runs_batter);
      const runsExtras = Number(r.runs_extras);
      const totalRuns = runsBatter + runsExtras;
      const innings = Number(r.innings);
      const isLegal = Boolean(r.is_legal);
      const isWicket = Boolean(r.is_wicket);

      if (innings === 1) {
        runningInn1.push({ totalRuns, isLegal, isWicket });
        inn1TotalRuns += totalRuns;
      } else {
        runningInn2.push({ totalRuns, isLegal, isWicket });
      }

      const scoreboard = computeInningsScoreboard({
        inningsBalls: innings === 1 ? runningInn1 : runningInn2,
        innings,
        maxOvers: match.maxOvers,
        teamA: match.teamA,
        teamB: match.teamB,
        target: innings === 2 ? inn1TotalRuns + 1 : null,
      });

      return {
        seq: Number(r.seq),
        matchId: r.match_id,
        innings,
        over: Number(r.over_num),
        ballInOver: Number(r.ball_in_over),
        isLegal,
        runsBatter,
        runsExtras,
        extraType: r.extra_type,
        totalRuns,
        isWicket,
        wicketType: r.wicket_type,
        batter: r.batter,
        bowler: r.bowler,
        commentary: r.commentary,
        scoreboard,
        createdAt: new Date(r.created_at).toISOString(),
      };
    });
  }

  setSimulatorRunning(running: boolean): void {
    this.simulatorRunning = running;
  }

  isSimulatorRunning(): boolean {
    return this.simulatorRunning;
  }

  toPublicUser(user: StoredUser): PublicUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };
  }

  // ---- Users & Auth ----

  async findUserByEmail(email: string): Promise<StoredUser | undefined> {
    const { rows } = await this.pool.query(
      `SELECT id, email, password_hash, name, role, created_at FROM users WHERE email = $1 LIMIT 1`,
      [email.trim().toLowerCase()]
    );
    const r = rows[0];
    if (!r) return undefined;
    return {
      id: r.id,
      email: r.email,
      passwordHash: r.password_hash,
      name: r.name,
      role: r.role as UserRole,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async findUserById(id: string): Promise<StoredUser | undefined> {
    const { rows } = await this.pool.query(
      `SELECT id, email, password_hash, name, role, created_at FROM users WHERE id = $1 LIMIT 1`,
      [id]
    );
    const r = rows[0];
    if (!r) return undefined;
    return {
      id: r.id,
      email: r.email,
      passwordHash: r.password_hash,
      name: r.name,
      role: r.role as UserRole,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async createFanUser(email: string, passwordHash: string, name: string): Promise<StoredUser> {
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO users (email, password_hash, name, role)
         VALUES ($1, $2, $3, 'fan')
         RETURNING id, email, password_hash, name, role, created_at`,
        [email.trim().toLowerCase(), passwordHash, name.trim()]
      );
      const r = rows[0];
      return {
        id: r.id,
        email: r.email,
        passwordHash: r.password_hash,
        name: r.name,
        role: 'fan',
        createdAt: new Date(r.created_at).toISOString(),
      };
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictError('An account with that email already exists.');
      }
      throw err;
    }
  }

  // ---- Matches & Balls ----

  async getMatch(matchId: string): Promise<StoredMatch | undefined> {
    const { rows } = await this.pool.query<MatchRow>(
      `SELECT * FROM matches WHERE id = $1 LIMIT 1`,
      [matchId]
    );
    return rows[0] ? this.mapMatch(rows[0]) : undefined;
  }

  async updateMatch(matchId: string, patch: Partial<StoredMatch>, knownMatch?: StoredMatch): Promise<StoredMatch> {
    const existing = knownMatch ?? (await this.getMatch(matchId));
    if (!existing) throw new NotFoundError(`Match '${matchId}' not found.`);
    const merged: StoredMatch = { ...existing, ...patch };
    const { rows } = await this.pool.query<MatchRow>(
      `UPDATE matches
       SET status = $2,
           current_innings = $3,
           max_overs = $4,
           loop_count = $5,
           striker = $6,
           non_striker = $7,
           bowler = $8,
           next_batter_idx = $9,
           last_bowler_idx = $10
       WHERE id = $1
       RETURNING *`,
      [
        matchId,
        merged.status,
        merged.currentInnings,
        merged.maxOvers,
        merged.loopCount,
        merged.striker,
        merged.nonStriker,
        merged.bowler,
        merged.nextBatterIdx,
        merged.lastBowlerIdx,
      ]
    );
    return this.mapMatch(rows[0]);
  }

  async getAllBallsForMatch(matchId: string, knownMatch?: StoredMatch): Promise<BallRecord[]> {
    const match = knownMatch ?? (await this.getMatch(matchId));
    if (!match) return [];
    const { rows } = await this.pool.query<BallRow>(
      `SELECT seq, match_id, innings, over_num, ball_in_over, is_legal, runs_batter, runs_extras, extra_type, is_wicket, wicket_type, batter, bowler, commentary, created_at
       FROM balls
       WHERE match_id = $1
       ORDER BY seq ASC`,
      [matchId]
    );
    return this.mapBallsWithScoreboards(match, rows);
  }

  async getBalls(matchId: string, since = 0): Promise<BallRecord[]> {
    const safeSince = Number.isFinite(since) ? Math.max(0, Math.floor(since)) : 0;
    const all = await this.getAllBallsForMatch(matchId);
    return all.filter((b) => b.seq > safeSince);
  }

  async getLastSeq(matchId: string): Promise<number> {
    const { rows } = await this.pool.query<{ max_seq: number | string | null }>(
      `SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = $1`,
      [matchId]
    );
    return Number(rows[0]?.max_seq ?? 0);
  }

  async insertBall(ball: BallRecord): Promise<BallRecord> {
    try {
      await this.pool.query(
        `INSERT INTO balls (
           match_id, seq, innings, over_num, ball_in_over, is_legal,
           runs_batter, runs_extras, extra_type, is_wicket, wicket_type,
           batter, bowler, commentary, created_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [
          ball.matchId,
          ball.seq,
          ball.innings,
          ball.over,
          ball.ballInOver,
          ball.isLegal,
          ball.runsBatter,
          ball.runsExtras,
          ball.extraType,
          ball.isWicket,
          ball.wicketType,
          ball.batter,
          ball.bowler,
          ball.commentary,
          ball.createdAt,
        ]
      );
      return ball;
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictError(`Duplicate sequence ${ball.seq} for match ${ball.matchId}`);
      }
      throw err;
    }
  }

  async updateBallCommentary(matchId: string, seq: number, commentary: string): Promise<void> {
    await this.pool.query(
      `UPDATE balls SET commentary = $3 WHERE match_id = $1 AND seq = $2`,
      [matchId, seq, commentary]
    );
  }

  async getMatchContext(matchId: string, targetInnings?: number): Promise<MatchContext | null> {
    const match = await this.getMatch(matchId);
    if (!match) return null;
    const balls = await this.getAllBallsForMatch(matchId, match);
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

  async getInningsSummaries(matchId: string): Promise<InningsSummary[]> {
    const { rows } = await this.pool.query(
      `SELECT innings, highlights, created_at
       FROM innings_summaries
       WHERE match_id = $1
       ORDER BY innings ASC`,
      [matchId]
    );
    return rows.map((r) => ({
      innings: Number(r.innings),
      highlights: Array.isArray(r.highlights) ? r.highlights : [],
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async saveInningsSummary(matchId: string, innings: number, highlights: string[]): Promise<InningsSummary> {
    const clean = highlights.slice(0, 3);
    const { rows } = await this.pool.query(
      `INSERT INTO innings_summaries (match_id, innings, highlights)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (match_id, innings)
       DO UPDATE SET highlights = EXCLUDED.highlights, created_at = NOW()
       RETURNING innings, highlights, created_at`,
      [matchId, innings, JSON.stringify(clean)]
    );
    const r = rows[0];
    return {
      innings: Number(r.innings),
      highlights: Array.isArray(r.highlights) ? r.highlights : clean,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async listMatches(): Promise<MatchListItem[]> {
    const { rows } = await this.pool.query<MatchRow>(`SELECT * FROM matches ORDER BY id ASC`);
    const items: MatchListItem[] = [];
    for (const row of rows) {
      const match = this.mapMatch(row);
      const [balls, summaries] = await Promise.all([
        this.getAllBallsForMatch(match.id, match),
        this.getInningsSummaries(match.id),
      ]);
      const ctx = buildMatchContext({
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
      });
      items.push({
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
        lastSeq: balls.length > 0 ? balls[balls.length - 1].seq : 0,
        inningsSummaries: summaries,
        recentBalls: ctx.recentBalls.slice(-8),
        currentStriker: ctx.currentStriker,
        currentNonStriker: ctx.currentNonStriker,
        currentBowler: ctx.currentBowler,
        resultText: ctx.resultText,
      });
    }
    return items;
  }

  // ---- Predictions & Leaderboard ----

  private mapPrediction(r: PredictionRow): PredictionRecord {
    return {
      id: r.id,
      matchId: r.match_id,
      userId: r.user_id,
      userName: r.user_name ?? 'Fan',
      innings: Number(r.innings),
      over: Number(r.over_num),
      bucket: r.bucket,
      pointsAwarded: r.points_awarded === null ? null : Number(r.points_awarded),
      actualRuns: r.actual_runs === null ? null : Number(r.actual_runs),
      actualBucket: r.actual_bucket,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async createPrediction(params: {
    matchId: string;
    userId: string;
    innings: number;
    over: number;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord> {
    const match = await this.getMatch(params.matchId);
    if (!match) throw new NotFoundError(`Match '${params.matchId}' not found.`);

    const balls = await this.getAllBallsForMatch(params.matchId, match);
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

    try {
      const { rows } = await this.pool.query<PredictionRow>(
        `INSERT INTO predictions (match_id, user_id, innings, over_num, bucket)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, match_id, user_id, innings, over_num, bucket, points_awarded, actual_runs, actual_bucket, created_at`,
        [params.matchId, params.userId, params.innings, params.over, params.bucket]
      );
      const user = await this.findUserById(params.userId);
      return this.mapPrediction({ ...rows[0], user_name: user?.name ?? 'Fan' });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictError('You have already submitted a prediction for this over.');
      }
      throw err;
    }
  }

  async getUserPredictions(matchId: string, userId: string): Promise<PredictionRecord[]> {
    const { rows } = await this.pool.query<PredictionRow>(
      `SELECT p.id, p.match_id, p.user_id, u.name AS user_name, p.innings, p.over_num,
              p.bucket, p.points_awarded, p.actual_runs, p.actual_bucket, p.created_at
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       WHERE p.match_id = $1 AND p.user_id = $2
       ORDER BY p.innings ASC, p.over_num ASC`,
      [matchId, userId]
    );
    return rows.map((r) => this.mapPrediction(r));
  }

  async scoreOverPredictions(
    matchId: string,
    innings: number,
    over: number
  ): Promise<{ scoredCount: number; leaderboard: LeaderboardEntry[] }> {
    const client = await this.pool.connect();
    let scoredCount = 0;
    try {
      await client.query('BEGIN');
      const sumRes = await client.query<{ over_runs: string }>(
        `SELECT COALESCE(SUM(runs_batter + runs_extras), 0) AS over_runs
         FROM balls
         WHERE match_id = $1 AND innings = $2 AND over_num = $3`,
        [matchId, innings, over]
      );
      const overRuns = Number(sumRes.rows[0]?.over_runs ?? 0);

      const pending = await client.query<{
        id: string;
        innings: number;
        over_num: number;
        bucket: PredictionBucket;
      }>(
        `SELECT id, innings, over_num, bucket
         FROM predictions
         WHERE match_id = $1
           AND points_awarded IS NULL
           AND (innings < $2 OR (innings = $2 AND over_num <= $3))`,
        [matchId, innings, over]
      );

      if (pending.rows.length > 0) {
        const overRunsRes = await client.query<{
          innings: number;
          over_num: number;
          over_runs: string;
        }>(
          `SELECT innings, over_num, COALESCE(SUM(runs_batter + runs_extras), 0) AS over_runs
           FROM balls
           WHERE match_id = $1
             AND (innings < $2 OR (innings = $2 AND over_num <= $3))
           GROUP BY innings, over_num`,
          [matchId, innings, over]
        );
        const runsByOver = new Map<string, number>();
        for (const r of overRunsRes.rows) {
          runsByOver.set(`${Number(r.innings)}:${Number(r.over_num)}`, Number(r.over_runs));
        }

        for (const row of pending.rows) {
          const key = `${Number(row.innings)}:${Number(row.over_num)}`;
          const actualRuns = runsByOver.get(key) ?? overRuns;
          const result = scorePrediction(row.bucket, actualRuns);
          await client.query(
            `UPDATE predictions
             SET points_awarded = $2, actual_runs = $3, actual_bucket = $4
             WHERE id = $1`,
            [row.id, result.points, actualRuns, result.actualBucket]
          );
          scoredCount += 1;
        }
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    const leaderboard = await this.getLeaderboard(matchId);
    return { scoredCount, leaderboard };
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const { rows } = await this.pool.query(
      `SELECT p.user_id,
              u.name AS user_name,
              COALESCE(SUM(COALESCE(p.points_awarded, 0)), 0) AS total_points,
              COUNT(*) FILTER (WHERE p.points_awarded = 10) AS correct_predictions,
              COUNT(*) FILTER (WHERE p.points_awarded = 3) AS adjacent_predictions,
              COUNT(*) AS total_predictions
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       WHERE p.match_id = $1
       GROUP BY p.user_id, u.name
       ORDER BY total_points DESC, correct_predictions DESC, u.name ASC`,
      [matchId]
    );
    return rows.map((r, idx) => ({
      rank: idx + 1,
      userId: r.user_id,
      userName: r.user_name,
      totalPoints: Number(r.total_points),
      correctPredictions: Number(r.correct_predictions),
      adjacentPredictions: Number(r.adjacent_predictions),
      totalPredictions: Number(r.total_predictions),
    }));
  }

  // ---- Fan Chat ----

  async getChatMessages(matchId: string, limit = 50): Promise<ChatMessage[]> {
    const safeLimit = Math.min(200, Math.max(1, limit));
    const { rows } = await this.pool.query(
      `SELECT id, match_id, user_id, user_name, text, created_at
       FROM chat_messages
       WHERE match_id = $1
       ORDER BY created_at DESC, id DESC
       LIMIT $2`,
      [matchId, safeLimit]
    );
    return rows
      .reverse()
      .map((r) => ({
        id: Number(r.id),
        matchId: r.match_id,
        userId: r.user_id,
        userName: r.user_name,
        text: r.text,
        createdAt: new Date(r.created_at).toISOString(),
      }));
  }

  async insertChatMessage(matchId: string, userId: string, userName: string, text: string): Promise<ChatMessage> {
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO chat_messages (match_id, user_id, user_name, text)
         VALUES ($1, $2, $3, $4)
         RETURNING id, match_id, user_id, user_name, text, created_at`,
        [matchId, userId, userName, text.trim()]
      );
      const r = rows[0];
      return {
        id: Number(r.id),
        matchId: r.match_id,
        userId: r.user_id,
        userName: r.user_name,
        text: r.text,
        createdAt: new Date(r.created_at).toISOString(),
      };
    } catch (err) {
      if ((err as { code?: string })?.code === '23503') {
        throw new NotFoundError(`Match '${matchId}' not found.`);
      }
      throw err;
    }
  }

  // ---- Push Subscriptions ----

  async savePushSubscription(params: {
    userId: string | null;
    endpoint: string;
    p256dh: string;
    auth: string;
  }): Promise<StoredPushSubscription> {
    const { rows } = await this.pool.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (endpoint)
       DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth
       RETURNING id, user_id, endpoint, p256dh, auth, created_at`,
      [params.userId, params.endpoint, params.p256dh, params.auth]
    );
    const r = rows[0];
    return {
      id: r.id,
      userId: r.user_id,
      endpoint: r.endpoint,
      p256dh: r.p256dh,
      auth: r.auth,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async getPushSubscriptionsCount(): Promise<number> {
    const { rows } = await this.pool.query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt FROM push_subscriptions`
    );
    return Number(rows[0]?.cnt ?? 0);
  }

  // ---- Atomic Demo Reset ----

  async resetMatch(
    matchId: string,
    opts?: { onlyIfCompleted?: boolean; title?: string; teamA?: string; teamB?: string }
  ): Promise<{ match: StoredMatch; didReset: boolean }> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const existingRes = await client.query<MatchRow>(
        `SELECT * FROM matches WHERE id = $1 FOR UPDATE`,
        [matchId]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new NotFoundError(`Match '${matchId}' not found.`);
      }

      if (opts?.onlyIfCompleted && existing.status !== 'completed') {
        await client.query('COMMIT');
        return { match: this.mapMatch(existing), didReset: false };
      }

      await client.query(`DELETE FROM balls WHERE match_id = $1`, [matchId]);
      await client.query(`DELETE FROM predictions WHERE match_id = $1`, [matchId]);
      await client.query(
        `DELETE FROM chat_messages
         WHERE match_id = $1
           AND id NOT IN (
             SELECT id FROM chat_messages
             WHERE match_id = $1
             ORDER BY created_at DESC, id DESC
             LIMIT 100
           )`,
        [matchId]
      );
      await client.query(`DELETE FROM innings_summaries WHERE match_id = $1`, [matchId]);

      const nextTitle = opts?.title ?? existing.title;
      const nextTeamA = opts?.teamA ?? existing.team_a;
      const nextTeamB = opts?.teamB ?? existing.team_b;
      const squadA = getTeamSquadNames(nextTeamA);
      const bowlersB = getTeamBowlers(nextTeamB);

      const updatedRes = await client.query<MatchRow>(
        `UPDATE matches
         SET title = $2,
             team_a = $3,
             team_b = $4,
             status = 'live',
             current_innings = 1,
             loop_count = loop_count + 1,
             striker = $5,
             non_striker = $6,
             bowler = $7,
             next_batter_idx = 2,
             last_bowler_idx = 0
         WHERE id = $1
         RETURNING *`,
        [matchId, nextTitle, nextTeamA, nextTeamB, squadA[0], squadA[1], bowlersB[0]]
      );
      await client.query('COMMIT');
      return { match: this.mapMatch(updatedRes.rows[0]), didReset: true };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async flushPersist(): Promise<void> {
    // Postgres commits immediately per query/transaction
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export { sanitizePgTarget };
