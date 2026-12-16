-- Which bridge releases a board is offered: stable ones only, or early access (GitHub pre-releases)
-- too (docs/superpowers/specs/2026-12-16-bridge-channels.md). The owner picks it on the Boards page.
ALTER TABLE boards ADD COLUMN bridge_channel TEXT NOT NULL DEFAULT 'stable' CHECK (bridge_channel IN ('stable', 'early'));
