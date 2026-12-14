-- A player's own sound for a leg won and for a match won, one MP3 each, played only on their own
-- screens. Counted with their voice packs against one storage limit (caller/service.ts usage).
-- Design: docs/superpowers/specs/2026-12-14-win-sounds.md
CREATE TABLE user_sounds (
  user_id    TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('leg', 'match')),
  mime       TEXT NOT NULL,
  size       INTEGER NOT NULL,
  bytes      BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind)
);
