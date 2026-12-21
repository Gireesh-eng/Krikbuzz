import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';

const rawPort = Number(process.env.PORT || 3000);
export const PORT =
  process.env.NODE_ENV !== 'production' && rawPort === 8080 ? 3000 : rawPort;
export const ENABLE_SIMULATOR = process.env.ENABLE_SIMULATOR !== 'false';
export const SIMULATOR_INTERVAL_MS = Math.max(500, Number(process.env.SIMULATOR_INTERVAL_MS || 3000));
export const MAX_OVERS_PER_INNINGS = Math.max(1, Number(process.env.MAX_OVERS_PER_INNINGS || 5));
export const MATCH_RESET_PAUSE_MS = Math.max(2000, Number(process.env.MATCH_RESET_PAUSE_MS || 10000));

// Use process.env.JWT_SECRET when provided; generate an ephemeral secret in memory otherwise.
export const JWT_SECRET = process.env.JWT_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

export const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').trim().toLowerCase();
export const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin1234';
export const FAN_EMAIL = (process.env.FAN_EMAIL || 'fan@krikbuzz.live').trim().toLowerCase();
export const FAN_PASSWORD = process.env.FAN_PASSWORD || 'fan1234';

export const DATA_DIR = path.resolve(process.cwd(), '.data');
export const DATA_FILE = path.resolve(DATA_DIR, 'krikbuzz-db.json');

export const CHAT_RATE_LIMIT_MAX = 5;
export const CHAT_RATE_LIMIT_WINDOW_MS = 10_000;
export const LLM_VIEWER_IDLE_WINDOW_MS = 120_000;
export const WS_HEARTBEAT_INTERVAL_MS = 25_000;
