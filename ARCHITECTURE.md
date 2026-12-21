# Krikbuzz Live — System Architecture

```mermaid
flowchart LR
  subgraph Clients["Clients (Web / Mobile PWA)"]
    UI["React + Vite + Tailwind UI"]
    WSClient["Native WebSocket Client"]
  end

  subgraph Edge["Edge / Load Balancer"]
    NGX["Nginx (/api + /ws Upgrade)"]
  end

  subgraph Backend["Stateless API Fleet"]
    API1["API Instance 1\n(ENABLE_SIMULATOR=true)"]
    API2["API Instance 2\n(ENABLE_SIMULATOR=false)"]
  end

  subgraph Infra["Data & AI Layer"]
    PG["PostgreSQL (Supabase)"]
    REDIS["Redis Pub/Sub & Rate Limit"]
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
  API1 -. "Async gated commentary / Q&A / moderation" .-> GEMINI
  API2 -. "Async gated commentary / Q&A / moderation" .-> GEMINI
```

## WebSocket Reconnect-Replay Flow (Zero Gaps, Zero Duplicates)

1. Client connects to `/ws?matchId=demo&since=S`.
2. Server immediately registers the socket in `replaying` state with a per-connection `liveBuffer` subscribed to `match:demo:events`.
3. Server queries historical balls where `seq > S` ordered by `seq ASC`, streaming each to the client while advancing `lastSentSeq`.
4. Server drains `liveBuffer`, dropping any buffered event whose `seq <= lastSentSeq`.
5. Server transitions the socket to `live` mode so subsequent Pub/Sub events stream directly.
6. Every 25 seconds the server issues `ws.ping()` and terminates unresponsive sockets to avoid proxy idle timeouts.

## Anti-Hallucination Q&A Pipeline

Raw ball rows are **never** passed to the LLM for mental arithmetic. Instead:
1. `buildMatchContext()` deterministically computes scoreboard totals, batting strike rates, bowling economies, fall of wickets, and over-by-over runs.
2. Only that compact aggregate JSON is passed to Gemini with a strict refusal system instruction.
3. If the LLM is unavailable or rate-limited, a deterministic stats resolver handles common queries and refuses off-topic questions.

## What Breaks First at 100,000 Concurrent Fans

1. **WebSocket Connection Memory & File Descriptors**: At ~100 KB per TLS + WS socket buffer, 100k connections require ~10 GB RAM and tuned `ulimit -n` / kernel `somaxconn`. Mitigation: horizontally scale stateless WS gateways (e.g., 20 instances × 5k sockets) behind L4/ALB load balancing.
2. **Redis Pub/Sub Single-Core Fan-Out**: A single Redis shard broadcasting every ball + chat message to 20–50 subscribers is fine, but broadcasting high-volume chat across all rooms on one channel saturates egress. Mitigation: shard by `matchId`, batch chat messages in 250ms coalesced frames, and move hot broadcast traffic to NATS JetStream or a dedicated WS push tier.
3. **Postgres Write Contention & Read Storms**: 100k reconnects simultaneously executing `SELECT * FROM balls WHERE match_id = $1 AND seq > $2` will melt a free-tier DB. Mitigation: keep a Redis sorted set or ring buffer of the last 300 balls per match for O(log N) replay without hitting Postgres, and use PgBouncer transaction pooling for writes.
4. **LLM Token Quotas & Latency**: Unbounded commentary or fan Q&A calls hit `429 RESOURCE_EXHAUSTED` immediately. Mitigation: generate commentary **once per ball** on the single simulator leader (never per fan), cache popular Q&A intents per `(matchId, lastSeq)` in Redis for 15–30 seconds, and enforce per-user Q&A rate limits.
