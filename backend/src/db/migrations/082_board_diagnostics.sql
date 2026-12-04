-- The latest bridge.diagnostics a board's bridge sent (versions, OS, which Autodarts runs its
-- Board Manager, counters per path), kept so the owner and a bug report have it while it is offline.
ALTER TABLE boards
  ADD COLUMN diagnostics JSONB,
  ADD COLUMN diagnostics_at TIMESTAMPTZ;
