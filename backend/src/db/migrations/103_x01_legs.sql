-- Each seat's X01 legs, one row per leg it threw in (stats/x01LegRows.ts, from the stored detail):
-- what the "last 100 legs" average and the Home form card read. Who the seat is and whether the
-- game counts come from game_players and game_sessions, so a claimed seat or an invalidated game
-- needs nothing here.
CREATE TABLE x01_legs (
  session_id TEXT NOT NULL REFERENCES game_sessions (id) ON DELETE CASCADE,
  seat INT NOT NULL,
  leg INT NOT NULL,
  darts INT NOT NULL,
  points INT NOT NULL,
  -- Darts thrown at a one-dart finish, and the score checked out (null: not checked out by this seat)
  tries INT NOT NULL,
  checkout INT,
  PRIMARY KEY (session_id, seat, leg)
);
