-- Whether the backend keeps a board's bridge.telemetry (its bridge's warnings and counters, re-emitted
-- as the server's own logs and metrics); the owner turns it off in the Diagnostics card.
ALTER TABLE boards ADD COLUMN telemetry_enabled BOOLEAN NOT NULL DEFAULT true;
