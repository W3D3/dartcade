-- Seasons: XP and level belong to a season (docs/superpowers/specs/2026-12-29-seasons-design.md).
-- Every XP row and total so far becomes Season 1's. The current season at an instant is the one
-- with the latest start at or before it (before the first start: the first), so seasons never
-- overlap or leave a gap. Its reward track is a track id from shared/progression.ts TRACKS.
CREATE TABLE seasons (
  id         INT PRIMARY KEY,
  name       TEXT NOT NULL,
  track      TEXT NOT NULL,
  starts_at  TIMESTAMPTZ NOT NULL UNIQUE,
  -- The planned end, shown to players; the season runs until the next one starts
  ends_at    TIMESTAMPTZ NOT NULL CHECK (ends_at > starts_at),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO seasons (id, name, track, starts_at, ends_at)
-- Vienna time (CEST both days): 1 Oct 2026, 00:00 to 31 Mar 2027, 23:59
VALUES (1, 'Opening season', 'season-1', '2026-10-01T00:00:00+02', '2027-03-31T23:59:59+02');

ALTER TABLE xp_ledger ADD COLUMN season_id INT NOT NULL DEFAULT 1 REFERENCES seasons(id);
ALTER TABLE xp_ledger ALTER COLUMN season_id DROP DEFAULT;
CREATE INDEX xp_ledger_season ON xp_ledger (user_id, season_id);

-- An account's XP and level in a season: a cache of its ledger rows, like user_progress was
CREATE TABLE season_progress (
  user_id    TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  season_id  INT NOT NULL REFERENCES seasons(id),
  xp         INT NOT NULL DEFAULT 0,
  level      INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, season_id)
);
INSERT INTO season_progress (user_id, season_id, xp, level, updated_at)
SELECT user_id, 1, xp_total, level, updated_at FROM user_progress WHERE xp_total > 0;

ALTER TABLE user_progress DROP COLUMN xp_total, DROP COLUMN level;
