-- Which bridge releases a board is offered (docs/superpowers/specs/2026-12-16-bridge-channels.md): a
-- channel id of backend/src/shared/bridgeChannels.ts, checked there, so a new channel needs no
-- migration; an id no longer in the list reads as the default. The owner picks it on the Boards page.
ALTER TABLE boards ADD COLUMN bridge_channel TEXT NOT NULL DEFAULT 'stable';
