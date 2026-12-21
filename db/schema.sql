-- Krikbuzz Live — PostgreSQL Schema (Supabase Free / Docker Postgres compatible)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('fan', 'admin')) DEFAULT 'fan',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
);

-- Safe migrations for existing Supabase tables created before these columns existed
ALTER TABLE matches ADD COLUMN IF NOT EXISTS max_overs INT NOT NULL DEFAULT 5;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS striker TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS non_striker TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS bowler TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS next_batter_idx INT NOT NULL DEFAULT 2;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS last_bowler_idx INT NOT NULL DEFAULT 0;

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
);

CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls (match_id, seq ASC);
CREATE INDEX IF NOT EXISTS idx_balls_match_innings_over ON balls (match_id, innings, over_num);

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
);

ALTER TABLE predictions ADD COLUMN IF NOT EXISTS actual_runs INT;
ALTER TABLE predictions ADD COLUMN IF NOT EXISTS actual_bucket TEXT CHECK (actual_bucket IS NULL OR actual_bucket IN ('0-5', '6-10', '11+'));

CREATE TABLE IF NOT EXISTS chat_messages (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_match_created ON chat_messages (match_id, created_at DESC);

CREATE TABLE IF NOT EXISTS innings_summaries (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings INT NOT NULL,
  highlights JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, innings)
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  endpoint TEXT UNIQUE NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed demo match (India vs Australia)
INSERT INTO matches (id, title, team_a, team_b, status, current_innings, max_overs, loop_count, striker, non_striker, bowler, next_batter_idx, last_bowler_idx)
VALUES ('demo', 'India vs Australia — T20 Live', 'India', 'Australia', 'live', 1, 5, 1, 'R. Sharma', 'S. Gill', 'M. Starc', 2, 0)
ON CONFLICT (id) DO NOTHING;
