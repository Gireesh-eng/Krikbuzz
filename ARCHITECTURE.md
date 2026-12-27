# Krikbuzz Live — System Architecture

## System Diagram

```mermaid
flowchart LR
  subgraph Clients["Clients (Web / Mobile PWA)"]
    UI["React 19 + Vite + Tailwind UI"]
    WSClient["Native WebSocket Client"]
  end

  subgraph Edge["Edge / Load Balancer"]
    NGX["Nginx (/api + /ws Upgrade)"]
  end

  subgraph Backend["Stateless API Fleet"]
    API1["API Instance 1\n(ENABLE_SIMULATOR=true)"]
    API2["API Instance 2\n(ENABLE_SIMULATOR=false)"]
  end

  subgraph Infra["Data, Realtime & AI Layer"]
    PG["PostgreSQL (Supabase)"]
    REDIS["Redis Pub/Sub"]
    GEMINI["Gemini API\n(@google/genai)"]
  end

  UI -- "HTTPS REST" --> NGX
  WSClient -- "WSS /ws?matchId=demo&since=N" --> NGX
  NGX --> API1
  NGX --> API2
  API1 --> PG
  API2 --> PG
  API1 <--> REDIS
  API2 <--> REDIS
  API1 -. "Ask AI fallback / moderation / innings summary" .-> GEMINI
  API2 -. "Ask AI fallback / moderation / innings summary" .-> GEMINI
```

In production on Render Free, a single Docker container serves both the built Vite static bundle (`dist/`) and the Express + `ws` backend on one origin, connected to **Supabase Postgres** (Session Pooler, IPv4) and **Redis Cloud**, kept awake by a 5-minute `/api/health` cron. For horizontal scale-out (**G1**), `docker-compose.yml` runs 2 API instances behind Nginx with Redis pub/sub fanning out events across nodes.

## Data Model (`db/schema.sql` + `server/pg-store.ts`)

| Table | Key Columns & Constraints | Purpose |
| --- | --- | --- |
| `users` | `id UUID PK`, `email UNIQUE`, `password_hash`, `name`, `role CHECK ('fan','admin') DEFAULT 'fan'` | Auth accounts & server-enforced roles |
| `matches` | `id TEXT PK`, `title`, `team_a`, `team_b`, `status`, `current_innings`, `max_overs`, `loop_count`, `striker`, `non_striker`, `bowler`, `next_batter_idx`, `last_bowler_idx` | Live match state (`demo` always active) |
| `balls` | `id BIGSERIAL PK`, `match_id FK`, `seq INT`, `innings`, `over_num`, `ball_in_over`, `is_legal`, `runs_batter`, `runs_extras`, `extra_type`, `is_wicket`, `wicket_type`, `batter`, `bowler`, `commentary`, `UNIQUE (match_id, seq)` | Append-only sequenced delivery log (`idx_balls_match_seq`) |
| `predictions` | `id UUID PK`, `match_id FK`, `user_id FK`, `innings`, `over_num`, `bucket CHECK ('0-5','6-10','11+')`, `points_awarded`, `actual_runs`, `actual_bucket`, `UNIQUE (match_id, user_id, innings, over_num)` | One prediction per fan per over; prevents double predictions at DB level |
| `chat_messages` | `id BIGSERIAL PK`, `match_id FK`, `user_id FK`, `user_name`, `text`, `created_at` | Public room chat history (`idx_chat_match_created`) |
| `innings_summaries` | `id BIGSERIAL PK`, `match_id FK`, `innings`, `highlights JSONB`, `UNIQUE (match_id, innings)` | Persisted 3-bullet innings summaries |
| `push_subscriptions` | `id UUID PK`, `user_id FK NULL`, `endpoint UNIQUE`, `p256dh`, `auth` | Web Push subscriptions for wicket alerts |
| `tournament_state` | `id TEXT PK`, `state JSONB`, `updated_at` | Persisted Champions T5 Cup bracket, standings, and archived season history |

## WebSocket Reconnect-Replay Flow (Zero Gaps, Zero Duplicates)

1. Client connects to `/ws?matchId=demo&since=S` (tracking its highest applied integer `seq`).
2. Server registers the socket in `replaying` state with a per-connection `liveBuffer` subscribed to `match:demo:events`.
3. Server queries historical balls where `seq > S` ordered by `seq ASC`, streaming each to the client while advancing `lastSentSeq`.
4. Server drains `liveBuffer`, dropping any buffered event whose `seq <= lastSentSeq` so concurrent arrivals never duplicate or overtake replay.
5. Server transitions the socket to `live` mode so subsequent Redis Pub/Sub events stream directly.
6. Every 25 seconds the server issues `ws.ping()` and terminates unresponsive sockets to avoid proxy idle timeouts.

## Anti-Hallucination Q&A Pipeline

Raw ball rows are **never** passed to the LLM for mental arithmetic. Instead:
1. `buildMatchContext()` and `computeTournamentLeaders()` deterministically compute scoreboard totals, batting strike rates, bowling economies, fall of wickets, over-by-over runs, standings, and season archives.
2. Exact/instant queries (and natural banter) resolve deterministically in milliseconds with zero LLM latency or quota cost.
3. Open-ended, unknown, or general cricket questions fall back to Gemini (`gemini-3.5-flash-lite` primary → `gemini-helium` fallback) receiving only that compact aggregate JSON with strict instructions to never invent numbers and to refuse unsupported external facts.
4. Both client and server sanitize response formatting and keep structured JSON output (`headline`, `body`, `stats`, `sections`) synchronized with live `matchTitle` and `snapshot`.

## Key Trade-Offs

- **Deterministic live commentary vs per-ball LLM calls:** Because `demo` loops 24/7 (1 ball every 3s = ~28,800 balls/day), calling an LLM on every background ball would exhaust free-tier quotas and risk blocking the feed. Outcome-rotated deterministic commentary (`buildDeterministicCommentary`) guarantees < 1 ms delivery, while reserving Gemini quota for user-initiated Ask AI, chat moderation, and innings summaries.
- **Fast-path Q&A + Gemini fallback:** Answering known stat intents deterministically gives ~instant responses and 100% numeric accuracy (matching the `Stats` and `Tournament` tabs verbatim), while the `gemini-3.5-flash-lite` → `gemini-helium` fallback handles random/open-ended phrasing warmly.
- **Shared public chat room:** Confirmed chat messages stay visible to signed-out viewers (like YouTube Live / Twitch) so guests see live community energy; logout clears only user-scoped state (drafts, pending optimistic rows, errors/cooldowns, predictions, `frozenView`, and session Ask AI history). Consecutive `"New match live"` dividers are collapsed so quiet rooms never stack system spam.
- **Supabase Session Pooler (`:5432`) vs Transaction Pooler (`:6543`):** A persistent long-lived Node + `ws` server benefits from the IPv4-compatible Session Pooler without serverless prepared-statement friction.
- **Single-origin Render deployment:** Serving Vite static files and Express/WS from one container avoids CORS complexity, keeps WebSocket upgrades on the same domain, and stays 100% within free-tier hosting.

## What Breaks First at 100,000 Concurrent Fans

1. **WebSocket Connection Memory & File Descriptors:** At ~100 KB per TLS + WS socket buffer, 100k connections require ~10 GB RAM and tuned `ulimit -n` / kernel `somaxconn`. *Mitigation:* horizontally scale stateless WS gateways (e.g., 20 instances × 5k sockets) behind L4/ALB load balancing.
2. **Redis Pub/Sub Single-Core Fan-Out:** Broadcasting high-volume chat across all rooms on one channel saturates egress. *Mitigation:* shard channels by `matchId`, coalesce chat frames every 250 ms, and move hot fan-out traffic to NATS JetStream or a dedicated push tier.
3. **Postgres Write Contention & Reconnect Read Storms:** 100k fans reconnecting simultaneously and querying `SELECT * FROM balls WHERE match_id = $1 AND seq > $2` will saturate a small DB. *Mitigation:* keep a Redis sorted set / ring buffer of the last 300 balls per match for in-memory replay, and use PgBouncer pooling for writes.
4. **LLM Token Quotas & Latency:** Per-fan LLM calls hit `429 RESOURCE_EXHAUSTED` immediately. *Mitigation:* cache popular Q&A intents per `(matchId, lastSeq)` in Redis for 15–30 seconds and enforce per-user Q&A rate limits.
