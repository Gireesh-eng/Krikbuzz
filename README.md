# Krikbuzz Live

Real-time, mobile-first cricket match centre with live ball-by-ball WebSocket streaming, AI-enriched commentary, SQL-grounded Q&A, over-by-over predictions, live leaderboard, and moderated fan chat.

## Local Quick Start

```bash
npm install
npm run dev
```

The server binds to `http://localhost:3000` with the native WebSocket hub mounted on `ws://localhost:3000/ws`.

### Production Multi-Instance Docker Setup (2 API instances + Nginx + Postgres + Redis)

```bash
cp .env.example .env
docker compose up --build
```

Nginx proxies `/api` and `/ws` (with Upgrade headers) across `api-1` (`ENABLE_SIMULATOR=true`) and `api-2` (`ENABLE_SIMULATOR=false`).

## Seeded Test Logins

| Role  | Email                  | Password    |
| ----- | ---------------------- | ----------- |
| Admin | `admin@krikbuzz.live`  | `admin1234` |
| Fan   | `fan@krikbuzz.live`    | `fan1234`   |

Override these with `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `FAN_EMAIL`, and `FAN_PASSWORD` environment variables.

## Running Tests

```bash
# Unit tests (cricket math, prediction locking/scoring, reconnect replay dedup)
npm run test:unit

# REST API contract test (against running server)
npx tsx tests/contract.test.ts

# 50-client WebSocket fan-out & reconnect replay test
npx tsx tests/ws-load.test.ts
```

## Feature Checklist

- **M1 Auth**: `POST /api/auth/signup` (enforces `fan` role), `POST /api/auth/login`, Bearer JWTs, bcryptjs hashing.
- **M2 Matches & Balls**: `GET /api/matches`, `GET /api/matches/:id/balls?since=<seq>`, Admin-only `POST /api/matches/:id/simulate`, 5-over auto-looping demo simulator.
- **M3 WebSocket Hub**: Native `ws` at `/ws?matchId=<id>&since=<seq>` with zero-gap, duplicate-free replay buffer and 25s ping/pong heartbeat.
- **M4 Predictions & Leaderboard**: Locking on started/past overs, unique `(match_id, user_id, innings, over)`, exact `10` / adjacent `3` / miss `0` scoring, live leaderboard broadcasts.
- **M5 Fan Chat**: Sliding-window 5 msgs / 10s rate limiter (`429`), fast profanity + optional LLM moderation (`422`), live broadcast.
- **M6 & G2 AI Features**: Non-blocking live commentary with viewer-aware quota gating, SQL-aggregate grounded Q&A (`POST /api/matches/:id/ask`), 3-bullet innings summaries.
- **M7 & Bonus**: Mobile-first dark broadcast UI, full scorecard, offline `localStorage` cache, installable PWA manifest + Service Worker, Voice Q&A (Web Speech API), and Wicket Alerts (Notifications / Web Push endpoint).

## AI Usage Log

- **Commentary (`server/ai.ts`)**: Generates 1 crisp sentence per delivery strictly from structured ball fields using Gemini (`gemini-helium`) via the `@google/genai` Interactions API when active viewers are present, with instant deterministic fallback so ball delivery is never blocked.
- **Ask the Match (`server/ai.ts`)**: Receives pre-aggregated `MatchContext` JSON (scoreboard, batting, bowling, fall of wickets, over summaries) and enforces strict anti-hallucination refusal for unrecorded or off-topic questions.
- **Moderation & Innings Summary (`server/ai.ts`)**: Filters abusive fan chat prior to persistence and produces 3 grounded highlights when each innings finishes.
