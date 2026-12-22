import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import Redis from 'ioredis';
import type { WsServerEvent } from '../src/shared/types';
import { CHAT_RATE_LIMIT_MAX, CHAT_RATE_LIMIT_WINDOW_MS } from './config';

type EventHandler = (event: WsServerEvent) => void;

function sanitizeRedisTarget(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return 'redis://<invalid-url>';
  }
}

/**
 * Pub/Sub event bus + shared Redis command client.
 * - When REDIS_URL is set: uses strictly 2 Redis connections total
 *   (1 shared client for commands/publishing/rate-limiting + 1 dedicated client for Pub/Sub),
 *   staying well within Redis Cloud Free's 30-connection cap.
 * - When REDIS_URL is unset: uses an in-process EventEmitter fallback.
 */
class MatchPubSub {
  private emitter = new EventEmitter();
  private redisCmd: Redis | null = null;
  private redisSub: Redis | null = null;
  private channelHandlers = new Map<string, Set<EventHandler>>();
  private redisActive = false;
  private instanceId = crypto.randomUUID();

  constructor() {
    this.emitter.setMaxListeners(500);
  }

  channelFor(matchId: string): string {
    return `match:${matchId}:events`;
  }

  isRedisEnabled(): boolean {
    return this.redisActive && this.redisCmd !== null;
  }

  getCommandClient(): Redis | null {
    return this.redisActive ? this.redisCmd : null;
  }

  async init(): Promise<void> {
    const rawRedisUrl = process.env.REDIS_URL?.trim();
    const redisUrl = rawRedisUrl ? rawRedisUrl.replace(/^["']|["']$/g, '') : '';
    if (!redisUrl) {
      console.log('[redis] REDIS_URL unset — using in-process Pub/Sub and rate limiter.');
      return;
    }

    const target = sanitizeRedisTarget(redisUrl);
    const useTls = redisUrl.startsWith('rediss://');
    let cmdClient: Redis | null = null;
    let subClient: Redis | null = null;

    try {
      const commonOptions = {
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        lazyConnect: true,
        connectTimeout: 5000,
        retryStrategy: (times: number) => (times > 3 ? null : Math.min(times * 250, 1000)),
        ...(useTls ? { tls: { rejectUnauthorized: false } } : {}),
      };

      cmdClient = new Redis(redisUrl, commonOptions);
      subClient = new Redis(redisUrl, commonOptions);

      cmdClient.on('connect', () => {
        console.log(`[redis:cmd] connect (${target})`);
      });
      cmdClient.on('ready', () => {
        console.log(`[redis:cmd] ready (${target})`);
      });
      cmdClient.on('error', (err) => {
        const code = (err as { code?: string })?.code;
        console.error(`[redis:cmd] error (${target})${code ? ` [${code}]` : ''}:`, err.message);
      });
      subClient.on('connect', () => {
        console.log(`[redis:sub] connect (${target})`);
      });
      subClient.on('ready', () => {
        console.log(`[redis:sub] ready (${target})`);
      });
      subClient.on('error', (err) => {
        const code = (err as { code?: string })?.code;
        console.error(`[redis:sub] error (${target})${code ? ` [${code}]` : ''}:`, err.message);
      });

      await Promise.all([cmdClient.connect(), subClient.connect()]);
      await cmdClient.ping();
      this.redisCmd = cmdClient;
      this.redisSub = subClient;
      this.redisActive = true;

      subClient.on('message', (channel, rawPayload) => {
        const handlers = this.channelHandlers.get(channel);
        if (!handlers || handlers.size === 0) return;
        let parsed: WsServerEvent;
        try {
          parsed = JSON.parse(rawPayload) as WsServerEvent;
        } catch {
          return;
        }
        for (const handler of handlers) {
          handler(parsed);
        }
      });

      console.log(`[redis] Connected to ${target} (2 clients: 1 shared cmd/publish/rate-limit, 1 dedicated pub/sub).`);
    } catch (err) {
      cmdClient?.disconnect();
      subClient?.disconnect();
      const code = (err as { code?: string })?.code;
      const msg = err instanceof Error ? err.message : String(err);
      console.error(
        `[redis] Failed to connect to ${target}${code ? ` [${code}]` : ''}: ${msg} — falling back to in-process Pub/Sub.`
      );
    }
  }

  /**
   * One-time live diagnostic against process.env.REDIS_URL.
   * Strictly masks password; never returns raw credentials.
   */
  async runDiagnostic(): Promise<{
    configured: boolean;
    maskedUrl: string;
    scheme: string;
    hadSurroundingQuotes: boolean;
    hasPassword: boolean;
    tlsEnabled: boolean;
    activeInServer: boolean;
    events: string[];
    ping: string | null;
    setCheck: string | null;
    getCheck: string | null;
    error: { code: string | null; name: string | null; message: string } | null;
  }> {
    const original = process.env.REDIS_URL ?? '';
    const trimmed = original.trim();
    const cleaned = trimmed.replace(/^["']|["']$/g, '');
    const hadSurroundingQuotes = cleaned !== trimmed;

    if (!cleaned) {
      return {
        configured: false,
        maskedUrl: '<unset>',
        scheme: 'none',
        hadSurroundingQuotes: false,
        hasPassword: false,
        tlsEnabled: false,
        activeInServer: this.isRedisEnabled(),
        events: ['REDIS_URL is unset in running server process'],
        ping: null,
        setCheck: null,
        getCheck: null,
        error: null,
      };
    }

    let maskedUrl = '<invalid-url>';
    let scheme = 'unknown';
    let hasPassword = false;
    let urlParseError: string | null = null;
    try {
      const u = new URL(cleaned);
      scheme = u.protocol;
      hasPassword = Boolean(u.password);
      const userPart = u.username ? `${u.username}:` : '';
      const passPart = u.password ? '***@' : '';
      maskedUrl = `${u.protocol}//${userPart}${passPart}${u.host}${u.pathname}`;
    } catch (e) {
      urlParseError = e instanceof Error ? e.message : String(e);
    }

    const tlsEnabled = cleaned.startsWith('rediss://');
    const events: string[] = [];
    let ping: string | null = null;
    let setCheck: string | null = null;
    let getCheck: string | null = null;
    let error: { code: string | null; name: string | null; message: string } | null = null;

    if (urlParseError) {
      const formatShape = {
        length: cleaned.length,
        startsWithRedisScheme: /^rediss?:\/\//i.test(cleaned),
        startsWithEnvName: /^REDIS_URL\s*=/i.test(cleaned),
        startsWithCliCmd: /^redis-cli\b/i.test(cleaned),
        containsWhitespace: /\s/.test(cleaned),
        atSignCount: (cleaned.match(/@/g) || []).length,
      };
      return {
        configured: true,
        maskedUrl,
        scheme,
        hadSurroundingQuotes,
        hasPassword,
        tlsEnabled,
        activeInServer: this.isRedisEnabled(),
        events: [`url_parse_error: ${urlParseError}`, `formatShape: ${JSON.stringify(formatShape)}`],
        ping: null,
        setCheck: null,
        getCheck: null,
        error: { code: 'ERR_INVALID_URL', name: 'TypeError', message: urlParseError },
      };
    }

    const diagClient = new Redis(cleaned, {
      lazyConnect: true,
      connectTimeout: 5000,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
      ...(tlsEnabled ? { tls: { rejectUnauthorized: false } } : {}),
    });

    diagClient.on('connect', () => {
      events.push('connect');
      console.log(`[redis:diag] connect (${maskedUrl})`);
    });
    diagClient.on('ready', () => {
      events.push('ready');
      console.log(`[redis:diag] ready (${maskedUrl})`);
    });
    diagClient.on('error', (err) => {
      const e = err as { code?: string; name?: string; message?: string };
      const msg = e?.message ?? String(err);
      events.push(`error: ${e?.code ? `[${e.code}] ` : ''}${msg}`);
      console.error(`[redis:diag] error (${maskedUrl}):`, e?.code ?? '', msg);
      if (!error) {
        error = {
          code: e?.code ?? null,
          name: e?.name ?? null,
          message: msg,
        };
      }
    });
    diagClient.on('close', () => {
      events.push('close');
    });

    try {
      await diagClient.connect();
      ping = await diagClient.ping();
      console.log(`[redis:diag] PING -> ${ping}`);
      setCheck = await diagClient.set('krikbuzz:check', 'ok', 'EX', 60);
      console.log(`[redis:diag] SET krikbuzz:check "ok" EX 60 -> ${setCheck}`);
      getCheck = await diagClient.get('krikbuzz:check');
      console.log(`[redis:diag] GET krikbuzz:check -> ${getCheck}`);
    } catch (err) {
      const e = err as { code?: string; name?: string; message?: string };
      const msg = e?.message ?? String(err);
      if (!error) {
        error = {
          code: e?.code ?? null,
          name: e?.name ?? null,
          message: msg,
        };
      }
      console.error(`[redis:diag] FAILED (${maskedUrl}):`, e?.code ?? '', msg);
    } finally {
      diagClient.disconnect();
    }

    return {
      configured: true,
      maskedUrl,
      scheme,
      hadSurroundingQuotes,
      hasPassword,
      tlsEnabled,
      activeInServer: this.isRedisEnabled(),
      events,
      ping,
      setCheck,
      getCheck,
      error,
    };
  }

  publish(matchId: string, event: WsServerEvent): void {
    const channel = this.channelFor(matchId);
    if (this.redisActive && this.redisCmd) {
      this.redisCmd.publish(channel, JSON.stringify(event)).catch((err) => {
        console.error('[redis] publish error:', err instanceof Error ? err.message : String(err));
      });
      return;
    }
    this.emitter.emit(channel, event);
  }

  subscribe(matchId: string, handler: EventHandler): () => void {
    const channel = this.channelFor(matchId);
    if (this.redisActive && this.redisSub) {
      let handlers = this.channelHandlers.get(channel);
      if (!handlers) {
        handlers = new Set();
        this.channelHandlers.set(channel, handlers);
        this.redisSub.subscribe(channel).catch((err) => {
          console.error('[redis] subscribe error:', err instanceof Error ? err.message : String(err));
        });
      }
      handlers.add(handler);
      return () => {
        const set = this.channelHandlers.get(channel);
        if (!set) return;
        set.delete(handler);
        if (set.size === 0) {
          this.channelHandlers.delete(channel);
          this.redisSub?.unsubscribe(channel).catch(() => undefined);
        }
      };
    }

    this.emitter.on(channel, handler);
    return () => {
      this.emitter.off(channel, handler);
    };
  }

  /**
   * Sliding-window rate limit using the single shared Redis command client when active:
   * strictly 5 messages per 10 seconds per user.
   */
  async checkChatRateLimitRedis(userId: string): Promise<{ allowed: boolean; retryAfterSeconds: number } | null> {
    if (!this.redisActive || !this.redisCmd) return null;
    const key = `ratelimit:chat:${userId}`;
    const now = Date.now();
    const windowStart = now - CHAT_RATE_LIMIT_WINDOW_MS;
    const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;

    try {
      const pipeline = this.redisCmd.multi();
      pipeline.zremrangebyscore(key, 0, windowStart);
      pipeline.zcard(key);
      const res = await pipeline.exec();
      const count = Number(res?.[1]?.[1] ?? 0);

      if (count >= CHAT_RATE_LIMIT_MAX) {
        const oldestRows = await this.redisCmd.zrange(key, 0, 0, 'WITHSCORES');
        const oldestTs = oldestRows.length >= 2 ? Number(oldestRows[1]) : now;
        const retryMs = Math.max(250, CHAT_RATE_LIMIT_WINDOW_MS - (now - oldestTs));
        return { allowed: false, retryAfterSeconds: Math.ceil(retryMs / 1000) };
      }

      const addPipe = this.redisCmd.multi();
      addPipe.zadd(key, now, member);
      addPipe.pexpire(key, CHAT_RATE_LIMIT_WINDOW_MS + 1000);
      await addPipe.exec();
      return { allowed: true, retryAfterSeconds: 0 };
    } catch (err) {
      console.error('[redis] rate limit check failed:', err instanceof Error ? err.message : String(err));
      return null;
    }
  }

  /**
   * Distributed leader lock so only ONE server instance drives the live simulator
   * and triggers automatic match resets when sharing the same Postgres + Redis.
   * Returns true if this instance holds leadership (or when Redis is unavailable).
   */
  async acquireSimulatorLeadership(matchId = 'demo', ttlMs = 15_000): Promise<boolean> {
    if (!this.redisActive || !this.redisCmd) return true;
    const key = `simulator:leader:${matchId}`;
    const lua = `
      if redis.call("GET", KEYS[1]) == ARGV[1] then
        redis.call("PEXPIRE", KEYS[1], ARGV[2])
        return 1
      end
      if redis.call("SET", KEYS[1], ARGV[1], "NX", "PX", ARGV[2]) then
        return 1
      end
      return 0
    `;
    try {
      const result = await this.redisCmd.eval(lua, 1, key, this.instanceId, String(ttlMs));
      return Number(result) === 1;
    } catch (err) {
      console.error('[redis] leader lock check failed:', err instanceof Error ? err.message : String(err));
      // Fail safe: pause auto-writes on Redis blip rather than risking duplicate resets
      return false;
    }
  }

  async releaseSimulatorLeadership(matchId = 'demo'): Promise<void> {
    if (!this.redisActive || !this.redisCmd) return;
    const key = `simulator:leader:${matchId}`;
    const lua = `
      if redis.call("GET", KEYS[1]) == ARGV[1] then
        return redis.call("DEL", KEYS[1])
      end
      return 0
    `;
    try {
      await this.redisCmd.eval(lua, 1, key, this.instanceId);
    } catch {
      // Lock expires automatically via TTL
    }
  }

  async close(): Promise<void> {
    await this.releaseSimulatorLeadership('demo');
    this.redisActive = false;
    this.channelHandlers.clear();
    const tasks: Promise<unknown>[] = [];
    if (this.redisSub) tasks.push(this.redisSub.quit().catch(() => this.redisSub?.disconnect()));
    if (this.redisCmd) tasks.push(this.redisCmd.quit().catch(() => this.redisCmd?.disconnect()));
    await Promise.all(tasks);
    this.redisSub = null;
    this.redisCmd = null;
  }
}

export const pubsub = new MatchPubSub();
