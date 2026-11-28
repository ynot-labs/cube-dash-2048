-- PlayGod (PLAYGOD.world) — Cube Dash 2048: Smash & Merge Runner
-- Cloudflare D1 SQLite Schema (Session P1 Foundation)

PRAGMA foreign_keys = ON;

-- 1. Users table (supports CrazyGames, Guest UUID, and future P2 WeChat OpenID / P3 Mobile accounts)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('crazygames', 'guest', 'wechat', 'apple', 'google')),
  external_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_login_at INTEGER NOT NULL,
  UNIQUE(provider, external_id)
);

CREATE INDEX IF NOT EXISTS idx_users_provider_ext ON users (provider, external_id);

-- 2. Cloud Saves table (versioned JSON blob with conflict resolution metadata)
CREATE TABLE IF NOT EXISTS saves (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1,
  crowns INTEGER NOT NULL DEFAULT 0,
  highest_stage INTEGER NOT NULL DEFAULT 1,
  best_cube INTEGER NOT NULL DEFAULT 2,
  best_score INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_saves_updated_at ON saves (updated_at DESC);

-- 3. Global & Weekly Leaderboards table with strict DESC score indexes for <40ms queries
CREATE TABLE IF NOT EXISTS leaderboards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'crazygames',
  week_key TEXT NOT NULL,
  stage_reached INTEGER NOT NULL,
  max_cube INTEGER NOT NULL,
  score INTEGER NOT NULL,
  max_combo INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(user_id, week_key)
);

CREATE INDEX IF NOT EXISTS idx_leaderboards_score_desc ON leaderboards (score DESC, updated_at ASC);
CREATE INDEX IF NOT EXISTS idx_leaderboards_weekly_score_desc ON leaderboards (week_key, score DESC, updated_at ASC);
CREATE INDEX IF NOT EXISTS idx_leaderboards_user_score ON leaderboards (user_id, score DESC);

-- 4. Remote Config table (source of truth backing KV edge cache)
CREATE TABLE IF NOT EXISTS remote_configs (
  config_key TEXT PRIMARY KEY,
  config_json TEXT NOT NULL,
  version TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Seed default production remote config matching Official Master Sheet 4_IAA变现与埋点配置表
INSERT OR IGNORE INTO remote_configs (config_key, config_json, version, updated_at)
VALUES (
  'default',
  '{"version":"1.0.0","updatedAt":1764336000000,"interstitialExemptRuns":3,"interstitialCooldownSec":60,"interstitialRunInterval":2,"crownMultiplierGlobal":1.0,"rvWinMultiplier":3,"rvStartMagnetSec":10,"rvReviveShieldSec":3,"featureFlags":{"feverMagnetBeam":true,"globalLeaderboard":true,"skinTrialPrompt":true}}',
  '1.0.0',
  1764336000000
);
