import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';
import express, { type NextFunction, type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  answerMatchQuestion,
  moderateChatMessage,
  touchApiActivity,
} from './server/ai';
import { JWT_SECRET, PORT } from './server/config';
import { getDb, initDatabase } from './server/db';
import { pubsub } from './server/pubsub';
import { simulator } from './server/simulator';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from './server/store';
import { wsHub } from './server/ws-hub';
import type { PublicUser, UserRole } from './src/shared/types';

interface JwtPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
}

interface AuthRequest extends Request {
  user?: PublicUser;
}

const signupSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(6).max(128),
  name: z.string().trim().min(2).max(80),
});

const loginSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(1).max(128),
});

const predictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(20),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

const chatSchema = z.object({
  text: z.string().trim().min(1).max(300),
});

const askSchema = z.object({
  question: z.string().trim().min(2).max(300),
});

const simulateSchema = z.object({
  action: z.enum(['step', 'start', 'stop', 'reset']).optional().default('step'),
});

const pushSubscribeSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({
    p256dh: z.string().min(1).max(500),
    auth: z.string().min(1).max(500),
  }),
});

function signToken(user: PublicUser): string {
  const payload: JwtPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '24h' });
}

const AUTH_USER_CACHE_TTL_MS = 30_000;
const authUserCache = new Map<string, { user: PublicUser; expiresAt: number }>();

async function extractUser(req: Request): Promise<PublicUser | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
    const cached = authUserCache.get(decoded.sub);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.user;
    }
    const db = getDb();
    const stored = await db.findUserById(decoded.sub);
    if (!stored) {
      authUserCache.delete(decoded.sub);
      return null;
    }
    const publicUser = db.toPublicUser(stored);
    authUserCache.set(decoded.sub, {
      user: publicUser,
      expiresAt: Date.now() + AUTH_USER_CACHE_TTL_MS,
    });
    return publicUser;
  } catch {
    return null;
  }
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  extractUser(req)
    .then((user) => {
      if (!user) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      req.user = user;
      next();
    })
    .catch(next);
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  extractUser(req)
    .then((user) => {
      if (!user) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      if (user.role !== 'admin') {
        res.status(403).json({ error: 'Admin privileges required' });
        return;
      }
      req.user = user;
      next();
    })
    .catch(next);
}

async function startServer(): Promise<void> {
  // 1. Initialize database FIRST (if DATABASE_URL is set and fails, NEVER fall back to JSON —
  //    log clearly and serve 503 with the sanitized reason so the dev server stays diagnosable).
  let dbStartupError: string | null = null;
  try {
    await initDatabase();
  } catch (err) {
    dbStartupError = err instanceof Error ? err.message : String(err);
    console.error('[krikbuzz] DATABASE INITIALIZATION FAILED (refusing silent fallback to JSON):', dbStartupError);
  }

  // 2. Initialize Redis Pub/Sub & shared command client (2 connections total when REDIS_URL is set)
  try {
    await pubsub.init();
  } catch (err) {
    console.error('[redis] Unexpected init error:', err instanceof Error ? err.message : String(err));
  }

  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use('/api', (req, _res, next) => {
    if (req.path !== '/health') {
      touchApiActivity();
    }
    next();
  });

  // ---- Health ----
  app.get('/api/health', (_req, res) => {
    if (dbStartupError) {
      res.status(503).json({
        status: 'error',
        db: 'postgres_connection_failed',
        reason: dbStartupError,
      });
      return;
    }
    res.status(200).json({ status: 'ok', db: getDb().mode, redis: pubsub.isRedisEnabled() ? 'connected' : 'in-process' });
  });

  // ---- One-time secret-masked Redis diagnostic ----
  app.get('/api/diagnostics/redis', async (_req, res) => {
    const report = await pubsub.runDiagnostic();
    res.status(report.error ? 502 : 200).json(report);
  });

  // Block all other API endpoints loudly when DATABASE_URL failed to connect (NO silent JSON fallback)
  app.use('/api', (req, res, next) => {
    if (dbStartupError && req.path !== '/health') {
      res.status(503).json({
        error: 'Database connection failed',
        reason: dbStartupError,
      });
      return;
    }
    next();
  });

  // ---- Auth (M1) ----
  app.post('/api/auth/signup', async (req, res, next) => {
    try {
      const parsed = signupSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid signup details', details: parsed.error.flatten() });
        return;
      }
      const db = getDb();
      const passwordHash = await bcrypt.hash(parsed.data.password, 10);
      const user = await db.createFanUser(parsed.data.email, passwordHash, parsed.data.name);
      const publicUser = db.toPublicUser(user);
      const token = signToken(publicUser);
      res.status(201).json({ token, user: publicUser });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Email and password are required' });
        return;
      }
      const db = getDb();
      const user = await db.findUserByEmail(parsed.data.email);
      if (!user) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }
      const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
      if (!valid) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }
      const publicUser = db.toPublicUser(user);
      const token = signToken(publicUser);
      res.status(200).json({ token, user: publicUser });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    res.status(200).json({ user: req.user });
  });

  // ---- Live Tournament State ----
  app.get('/api/tournament', async (_req, res, next) => {
    try {
      const tournament = await getDb().getTournament();
      res.status(200).json({ tournament });
    } catch (err) {
      next(err);
    }
  });

  // ---- Matches & Balls (M2) ----
  app.get('/api/matches', async (_req, res, next) => {
    try {
      const matches = await getDb().listMatches();
      res.status(200).json({ matches });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/matches/:id', async (req, res, next) => {
    try {
      const db = getDb();
      const matchId = req.params.id;
      const match = await db.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: `Match '${matchId}' not found` });
        return;
      }
      const inningsParam = req.query.innings ? Number(req.query.innings) : undefined;
      const [balls, inningsSummaries] = await Promise.all([
        db.getAllBallsForMatch(matchId, match),
        db.getInningsSummaries(matchId),
      ]);
      const { buildMatchContext } = await import('./src/shared/cricket');
      const context = buildMatchContext({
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
        targetInnings: inningsParam === 1 || inningsParam === 2 ? inningsParam : undefined,
      });
      const listItem = {
        id: match.id,
        title: match.title,
        teamA: match.teamA,
        teamB: match.teamB,
        status: match.status,
        currentInnings: match.currentInnings,
        maxOvers: match.maxOvers,
        loopCount: match.loopCount,
        runs: context.scoreboard.runs,
        wickets: context.scoreboard.wickets,
        overs: context.scoreboard.overs,
        runRate: context.scoreboard.runRate,
        scoreboard: context.scoreboard,
        innings1Score: context.innings1Score,
        simulatorRunning: db.isSimulatorRunning(),
        lastSeq: balls.length > 0 ? balls[balls.length - 1].seq : 0,
        inningsSummaries,
        recentBalls: context.recentBalls.slice(-8),
        currentStriker: context.currentStriker,
        currentNonStriker: context.currentNonStriker,
        currentBowler: context.currentBowler,
        resultText: context.resultText,
      };
      res.status(200).json({
        match: listItem,
        context,
        inningsSummaries,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/matches/:id/balls', async (req, res, next) => {
    try {
      const db = getDb();
      const matchId = req.params.id;
      if (!(await db.getMatch(matchId))) {
        res.status(404).json({ error: `Match '${matchId}' not found` });
        return;
      }
      const sinceRaw = req.query.since;
      const since = sinceRaw !== undefined ? Number(sinceRaw) : 0;
      if (!Number.isFinite(since) || since < 0) {
        res.status(400).json({ error: 'Query param `since` must be a non-negative integer' });
        return;
      }
      const balls = await db.getBalls(matchId, Math.floor(since));
      res.status(200).json({ balls });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/matches/:id/simulate', requireAdmin, async (req: AuthRequest, res, next) => {
    try {
      const db = getDb();
      const matchId = req.params.id;
      if (!(await db.getMatch(matchId))) {
        res.status(404).json({ error: `Match '${matchId}' not found` });
        return;
      }
      const parsed = simulateSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid simulate action' });
        return;
      }
      const { action } = parsed.data;
      if (action === 'start') {
        simulator.start(matchId);
        res.status(200).json({ ok: true, action, simulatorRunning: true });
        return;
      }
      if (action === 'stop') {
        simulator.stop(matchId);
        res.status(200).json({ ok: true, action, simulatorRunning: false });
        return;
      }
      if (action === 'reset') {
        await simulator.reset(matchId);
        res.status(200).json({ ok: true, action, simulatorRunning: db.isSimulatorRunning() });
        return;
      }
      const ball = await simulator.step(matchId);
      const match = (await db.listMatches()).find((m) => m.id === matchId);
      res.status(200).json({ ok: true, action, ball, match });
    } catch (err) {
      next(err);
    }
  });

  // ---- Predictions & Leaderboard (M4) ----
  app.get('/api/matches/:id/predictions', requireAuth, async (req: AuthRequest, res, next) => {
    try {
      const db = getDb();
      const matchId = req.params.id;
      if (!(await db.getMatch(matchId))) {
        res.status(404).json({ error: `Match '${matchId}' not found` });
        return;
      }
      const predictions = await db.getUserPredictions(matchId, req.user!.id);
      res.status(200).json({ predictions });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/matches/:id/predictions', requireAuth, async (req: AuthRequest, res, next) => {
    try {
      const matchId = req.params.id;
      const parsed = predictionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid prediction payload', details: parsed.error.flatten() });
        return;
      }
      const prediction = await getDb().createPrediction({
        matchId,
        userId: req.user!.id,
        innings: parsed.data.innings,
        over: parsed.data.over,
        bucket: parsed.data.bucket,
      });
      res.status(201).json({ prediction });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/matches/:id/leaderboard', async (req, res, next) => {
    try {
      const db = getDb();
      const matchId = req.params.id;
      if (!(await db.getMatch(matchId))) {
        res.status(404).json({ error: `Match '${matchId}' not found` });
        return;
      }
      const leaderboard = await db.getLeaderboard(matchId);
      res.status(200).json({ leaderboard });
    } catch (err) {
      next(err);
    }
  });

  // ---- Fan Chat, Rate Limiting & AI Moderation (M5) ----
  app.get('/api/matches/:id/chat', async (req, res, next) => {
    try {
      const db = getDb();
      const matchId = req.params.id;
      if (!(await db.getMatch(matchId))) {
        res.status(404).json({ error: `Match '${matchId}' not found` });
        return;
      }
      const limit = Number(req.query.limit || 50);
      const messages = await db.getChatMessages(matchId, Number.isFinite(limit) ? limit : 50);
      res.status(200).json({ messages });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/matches/:id/chat', requireAuth, async (req: AuthRequest, res, next) => {
    try {
      const db = getDb();
      const matchId = req.params.id;
      const parsed = chatSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Message text is required (max 300 characters)' });
        return;
      }

      const match = await db.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: `Match '${matchId}' not found` });
        return;
      }

      // Check rate limit first to avoid burning Gemini moderation quota on spam floods
      const limitCheck = await db.checkChatRateLimit(req.user!.id);
      if (!limitCheck.allowed) {
        res.setHeader('Retry-After', String(limitCheck.retryAfterSeconds));
        res.status(429).json({
          error: `Rate limit exceeded. Try again in ${limitCheck.retryAfterSeconds}s.`,
          retryAfterSeconds: limitCheck.retryAfterSeconds,
        });
        return;
      }

      const moderation = await moderateChatMessage(parsed.data.text);
      if (!moderation.allowed) {
        res.status(422).json({ error: moderation.reason || 'Message blocked by moderation' });
        return;
      }

      const message = await db.insertChatMessage(
        matchId,
        req.user!.id,
        req.user!.name,
        parsed.data.text
      );

      pubsub.publish(matchId, {
        type: 'chat',
        matchId,
        message,
      });

      res.status(201).json({ message });
    } catch (err) {
      next(err);
    }
  });

  // ---- Grounded Q&A (M6b) ----
  app.post('/api/matches/:id/ask', async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const context = await getDb().getMatchContext(matchId);
      if (!context) {
        res.status(404).json({ error: `Match '${matchId}' not found` });
        return;
      }
      const parsed = askSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter a valid question.' });
        return;
      }
      const db = getDb();
      const [tournament, allBalls] = await Promise.all([
        matchId === 'demo' ? db.getTournament() : Promise.resolve(null),
        db.getAllBallsForMatch(matchId),
      ]);
      const result = await answerMatchQuestion(
        parsed.data.question,
        context,
        tournament,
        allBalls
      );
      const sb = context.scoreboard;
      res.status(200).json({
        answer: result.answer,
        grounded: result.grounded,
        scope: result.scope,
        clarifyingOptions: result.clarifyingOptions,
        structured: result.structured,
        source: result.source,
        matchTitle: `${context.teamA} vs ${context.teamB}`,
        snapshot: `${sb.battingTeam} ${sb.runs}/${sb.wickets} (${sb.overs} ov)`,
      });
    } catch (err) {
      next(err);
    }
  });

  // ---- Web Push Subscription (Bonus) ----
  app.get('/api/push/public-key', async (_req, res, next) => {
    try {
      res.status(200).json({
        publicKey: process.env.VAPID_PUBLIC_KEY || null,
        subscribedCount: await getDb().getPushSubscriptionsCount(),
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/push/subscribe', async (req, res, next) => {
    try {
      const parsed = pushSubscribeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid push subscription payload' });
        return;
      }
      const user = await extractUser(req);
      const saved = await getDb().savePushSubscription({
        userId: user?.id ?? null,
        endpoint: parsed.data.endpoint,
        p256dh: parsed.data.keys.p256dh,
        auth: parsed.data.keys.auth,
      });
      res.status(201).json({ subscribed: true, id: saved.id });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ConflictError || err instanceof BadRequestError || err instanceof NotFoundError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[server] unhandled error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  if (!dbStartupError) {
    wsHub.attach(httpServer);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    const dbStatus = dbStartupError ? 'postgres_failed (503 mode, no JSON fallback)' : getDb().mode;
    console.log(
      `[krikbuzz] HTTP + WS server listening on http://0.0.0.0:${PORT} (db: ${dbStatus}, redis: ${pubsub.isRedisEnabled() ? 'connected' : 'in-process'}, ws: ${dbStartupError ? 'disabled' : '/ws'})`
    );
    if (!dbStartupError) {
      simulator.boot().catch((err) => {
        console.error('[simulator] boot error:', err instanceof Error ? err.message : String(err));
      });
    }
  });

  const shutdown = async () => {
    simulator.stop('demo');
    wsHub.close();
    await pubsub.close();
    if (!dbStartupError) {
      await getDb().close();
    }
    httpServer.close(() => process.exit(0));
  };
  process.on('SIGINT', () => { shutdown().catch(() => process.exit(1)); });
  process.on('SIGTERM', () => { shutdown().catch(() => process.exit(1)); });
}

startServer().catch((err) => {
  console.error('[krikbuzz] FATAL startup error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
