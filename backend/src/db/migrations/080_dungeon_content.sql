-- Dungeons & Darts content an admin edits at runtime to prototype and balance (backend/src/db/dungeonContent.ts):
-- one saved document per part (the admin page that edits it: segments, later enemies and artifacts),
-- holding only what differs from the code. New runs play it; the code stays the source of truth.
CREATE TABLE dungeon_content (
  part TEXT PRIMARY KEY,
  doc JSONB NOT NULL,
  updated_by TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
