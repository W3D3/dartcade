-- Webhooks (flag webhooks.enabled; docs/superpowers/specs/2026-12-26-webhooks-design.md): a player's
-- own requests sent on game events, from the server (remote) or the board's bridge (local).
-- Header values and the signing secret are write-only: the API never returns them.
CREATE TABLE webhooks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  event TEXT NOT NULL,
  conditions JSONB NOT NULL,
  target TEXT NOT NULL CHECK (target IN ('remote', 'local')),
  -- A local webhook's sending board; a deleted board leaves it without one until another is picked
  board_id TEXT REFERENCES boards (id) ON DELETE SET NULL,
  method TEXT NOT NULL,
  url TEXT NOT NULL,
  -- [{ "name": ..., "value": ... }]
  headers JSONB NOT NULL DEFAULT '[]',
  body_type TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  timeout_ms INTEGER NOT NULL,
  retries SMALLINT NOT NULL DEFAULT 0,
  cooldown_s INTEGER NOT NULL DEFAULT 0,
  signing_secret TEXT,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  -- 'failing': paused after too many failures in a row
  paused_reason TEXT,
  last_at TIMESTAMPTZ,
  last_ok BOOLEAN,
  last_status INTEGER,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX webhooks_user ON webhooks (user_id);

-- The last deliveries of each webhook, pruned by the 5-minute sweep (the last 50, at most 30 days)
CREATE TABLE webhook_deliveries (
  id BIGSERIAL PRIMARY KEY,
  webhook_id TEXT NOT NULL REFERENCES webhooks (id) ON DELETE CASCADE,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  event TEXT NOT NULL,
  test BOOLEAN NOT NULL,
  via TEXT NOT NULL CHECK (via IN ('remote', 'local')),
  ok BOOLEAN NOT NULL,
  status INTEGER,
  duration_ms INTEGER NOT NULL,
  error TEXT,
  excerpt TEXT
);
CREATE INDEX webhook_deliveries_webhook ON webhook_deliveries (webhook_id, at DESC);
