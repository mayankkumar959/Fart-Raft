-- Fart Raft: Neon PostgreSQL Database Schema
-- Automatically initialized on first API call, or run manually in Neon SQL Editor.

CREATE TABLE IF NOT EXISTS rooms (
  code VARCHAR(8) PRIMARY KEY,
  host_player_id VARCHAR(64) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'lobby',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS room_players (
  room_code VARCHAR(8) NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  player_id VARCHAR(64) NOT NULL,
  nickname VARCHAR(24) NOT NULL,
  seat_index SMALLINT NOT NULL CONSTRAINT room_players_six_seats CHECK (seat_index BETWEEN 0 AND 5),
  is_ready BOOLEAN NOT NULL DEFAULT FALSE,
  is_host BOOLEAN NOT NULL DEFAULT FALSE,
  last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (room_code, player_id)
);

CREATE TABLE IF NOT EXISTS webrtc_signals (
  id BIGSERIAL PRIMARY KEY,
  room_code VARCHAR(8) NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  from_player_id VARCHAR(64) NOT NULL,
  to_player_id VARCHAR(64) NOT NULL,
  signal_type VARCHAR(20) NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webrtc_signals_lookup
  ON webrtc_signals (room_code, to_player_id, id);

CREATE TABLE IF NOT EXISTS leaderboard_runs (
  id BIGSERIAL PRIMARY KEY,
  room_code VARCHAR(8),
  mode VARCHAR(16) NOT NULL DEFAULT 'solo',
  team_names JSONB NOT NULL,
  time_ms INTEGER NOT NULL CHECK (time_ms > 0),
  pops_count INTEGER NOT NULL DEFAULT 0,
  player_count SMALLINT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_best_time
  ON leaderboard_runs (time_ms ASC, created_at DESC);

-- Deluxe upgrade: additive, leaves legacy room codes and course rankings intact.
-- Prepared locally; do not run against a live database until release is approved.
DO $$ BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('fart-raft-deluxe-additive-v1', 0));
  ALTER TABLE rooms ADD COLUMN IF NOT EXISTS match_epoch INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE rooms ADD COLUMN IF NOT EXISTS mutators JSONB;
  ALTER TABLE rooms ADD COLUMN IF NOT EXISTS cosmetics JSONB;
  ALTER TABLE leaderboard_runs ADD COLUMN IF NOT EXISTS rules_key VARCHAR(16) NOT NULL DEFAULT 'classic';
  ALTER TABLE leaderboard_runs ADD COLUMN IF NOT EXISTS ghost_path JSONB;
  ALTER TABLE leaderboard_runs ADD COLUMN IF NOT EXISTS attempt_id VARCHAR(36);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_leaderboard_attempt ON leaderboard_runs(attempt_id);
END $$;

-- Bounded latest-state mailbox used only when real-time connections fail.
CREATE TABLE IF NOT EXISTS game_relay_states (room_code VARCHAR(8) NOT NULL, player_id VARCHAR(64) NOT NULL, payload JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(room_code,player_id), FOREIGN KEY(room_code,player_id) REFERENCES room_players(room_code,player_id) ON DELETE CASCADE);
