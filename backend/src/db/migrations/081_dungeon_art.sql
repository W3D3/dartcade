-- The Dungeons & Darts art library: images an admin uploads (artifact icons). Kept in the database,
-- never in git, because the pack they come from may not be redistributed (backend/src/dungeon/art.ts
-- checks every upload). A gif row keeps the first frame as static_png and plays animated_gif on a trigger.
CREATE TABLE dungeon_art (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('png', 'gif')),
  static_png BYTEA NOT NULL,
  animated_gif BYTEA,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  -- Total play time of the gif in milliseconds (null for a png)
  duration_ms INTEGER,
  -- Hash of the bytes: the image URLs carry it, so a replaced image is fetched anew
  etag TEXT NOT NULL,
  uploaded_by TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((kind = 'gif') = (animated_gif IS NOT NULL))
);
