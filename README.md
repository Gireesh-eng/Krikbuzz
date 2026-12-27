# Krikbuzz Live

Real-time, mobile-first cricket match centre with live ball-by-ball WebSocket streaming, grounded AI commentary and Q&A, over-by-over predictions, live leaderboard, moderated fan chat, and a looping Champions T5 Cup tournament archive.

- **Live App:** https://krikbuzz-live-vyq9.onrender.com
- **Repository:** https://github.com/Gireesh-eng/Krikbuzz
- **Health Check:** https://krikbuzz-live-vyq9.onrender.com/api/health

## Tech Stack

- **Frontend:** React 19, Vite, Tailwind CSS v4, Phosphor Icons, native WebSockets, PWA (`manifest.json` + `sw.js`)
- **Backend:** Node 22 + Express (`server.ts`), `ws` WebSocket hub, `zod` validation, `bcryptjs` + JWT auth
- **Storage & Pub/Sub:** PostgreSQL (Supabase Session Pooler in production, JSON fallback in local dev) + Redis (`ioredis` pub/sub fan-out across instances)
- **AI:** Google Gemini (`@google/genai` Interactions API — `gemini-3.5-flash-lite` primary with `gemini-helium` fallback)
- **Hosting:** Render Free Docker Web Service (kept awake via 5-min `/api/health` cron), Supabase Postgres, Redis Cloud, GitHub Actions CI/CD (7 jobs including 4-viewport Playwright E2E)

## Local Quick Start

```bash
cp .env.example .env
npm install
npm run dev
```

The server binds to `http://localhost:3000` with the native WebSocket hub mounted on `ws://localhost:3000/ws`.

### Multi-Instance Docker Setup (2 API instances + Nginx + Postgres + Redis)

```bash
cp .env.example .env
docker compose up --build
```

Nginx proxies `/api` and `/ws` (with WebSocket `Upgrade` headers) across `api-1` (`ENABLE_SIMULATOR=true`) and `api-2` (`ENABLE_SIMULATOR=false`).

## Environment Variables

See [`.env.example`](.env.example):
- `GEMINI_API_KEY` — Gemini API key for Ask the Match fallback, AI chat moderation, and innings summaries
- `DATABASE_URL` / `DIRECT_URL` — PostgreSQL connection string (uses local `.data/krikbuzz-db.json` fallback if unset)
- `REDIS_URL` — Redis connection string for multi-instance WebSocket pub/sub
- `JWT_SECRET` — Secret for signing Bearer JWTs (falls back to ephemeral random bytes in dev)
- `ENABLE_SIMULATOR`, `SIMULATOR_INTERVAL_MS`, `MAX_OVERS_PER_INNINGS` — Always-live `demo` simulator controls (default: 1 ball every 3s, 5 overs/innings)
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` — Optional Web Push keys

## Test Logins & Roles

- **Fan account:** Sign up directly in the app (`Sign in` → `Create account`) or via `POST /api/auth/signup`. Every new signup automatically receives `role: "fan"` (server-enforced).
- **Admin account:** No hardcoded admin credentials are committed in this repository. To promote a test account to admin in Postgres:
  ```sql
  UPDATE users SET role = 'admin' WHERE email = 'your-admin@example.com';
  ```
  Admin users unlock `Controls` in the scoreboard header and `POST /api/matches/:id/simulate` (`403 Forbidden` for `fan`).

## Required API Contract

| Method & Path | Purpose |
| --- | --- |
| `GET /api/health` | Returns `{ "status": "ok", "db": "postgres", "redis": "connected" }` |
| `POST /api/auth/signup` | `{ email, password, name }` → `{ token, user }` (enforces `fan` role) |
| `POST /api/auth/login` | `{ email, password }` → `{ token, user }` (Bearer JWT auth) |
| `GET /api/matches` | Lists live matches (`demo` always active) |
| `GET /api/matches/:id/balls?since=<seq>` | Returns `{ balls: [...] }` strictly after `seq` in ascending order |
| `WS /ws?matchId=<id>&since=<seq>` | Replays missed balls in order, then streams `{ type: "ball", seq, ... }` live |
| `POST /api/matches/:id/predictions` | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`), locked once over starts |
| `GET /api/matches/:id/leaderboard` | Live ranked prediction leaderboard |
| `POST /api/matches/:id/chat` | `{ text }` — rate limited (5 msgs / 10s → `429`), AI moderated (`422`) |
| `POST /api/matches/:id/ask` | `{ question }` → `{ answer, structured, source, scope }` (grounded Q&A) |
| `POST /api/matches/:id/simulate` | Admin-only simulation controls (`step`, `start`, `stop`, `reset`) |

## Running Tests

```bash
# Type-check
npm run lint

# Unit tests (32 tests: cricket math, chat sync/divider collapse, analytics, tournament & Q&A)
npm run test:unit

# Full local check (lint + unit tests + production build)
npm run verify

# REST API contract test (against a running server)
npm run test:contract

# 50-client WebSocket fan-out & reconnect replay test
npx tsx tests/ws-load.test.ts

# Playwright E2E suite (desktop-1440, laptop-1280, tablet-768, mobile-390)
npm run test:e2e
```

## Feature Status

| ID | Feature | Status |
| --- | --- | --- |
| **M1** | Auth & server-enforced roles (`fan` / `admin`) | Done (live) |
| **M2** | Sequenced live feed, legal-ball overs, accurate run rate & scorecard | Done (live) |
| **M3** | WebSocket fan-out (< 1s) + gapless, duplicate-free `since=<seq>` replay | Done (live) |
| **M4** | Over predictions, lock before over start, no duplicates, `10/3/0` scoring, leaderboard | Done (live) |
| **M5** | Realtime fan chat, 5 msgs / 10s rate limit (`429`), AI moderation (`422`) | Done (live) |
| **M6** | Grounded per-ball commentary + `"Ask the match"` (never invents stats) | Done (live) |
| **M7** | Mobile-first responsive UI, loading/empty/error states, keyboard & ARIA basics | Done (live) |
| **G1** | Horizontal WS scaling across 2 instances with Redis pub/sub (`docker-compose.yml`) | Done (Redis live) |
| **G2** | 3-highlight AI innings summary when an innings ends | Done (live) |
| **Bonus** | Wicket alerts (Notifications / Push), offline PWA scorecard, Voice `"Ask the match"` | Done (live) |

## AI Usage Log

- **Development workflow:** Built and iterated using AI coding assistants (reviewing every diff, verifying with unit tests, Playwright E2E across 4 viewports, and live production smoke checks).
- **Per-ball commentary (`server/ai.ts`, `src/shared/cricket.ts`):** Uses deterministic outcome-rotated commentary (`buildDeterministicCommentary`) generated strictly from each ball's fields so 24/7 background simulation never blocks the live feed or exhausts API quota.
- **Ask the Match (`server/ai.ts`, `src/shared/tournament-qa.ts`):** Deterministic fast-path handles greetings/banter, live match stats, season leaders, points tables, squads, and archived tournament history instantly. Open-ended, unknown, or general cricket questions fall back to Gemini (`gemini-3.5-flash-lite` primary → `gemini-helium` fallback via `@google/genai` Interactions API) receiving only pre-aggregated JSON — never raw ball rows — with strict anti-hallucination refusal for unsupported external facts.
- **Chat Moderation (`server/ai.ts`):** Fast deterministic profanity/link guard (< 1 ms) plus `gemini-3.5-flash-lite` classification returning HTTP `422` for abusive messages.
- **Innings Summary (`server/ai.ts`):** Produces exactly 3 concise grounded highlights at innings end via `gemini-3.5-flash-lite` (with deterministic fallback and 2-decimal run-rate normalization).
