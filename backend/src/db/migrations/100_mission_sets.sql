-- Daily and weekly mission sets (canvas Missions, Admin-Missions): admins schedule a mission per
-- period, difficulty and start date; a player clears it by completing that mission while the slot is
-- theirs (backend/src/shared/missionSets.ts). A slot's key is its period, difficulty and the date it
-- starts on (a weekly one's Monday). mission_id null: the mission was deleted since, the slot is empty.
CREATE TABLE mission_slots (
  period TEXT NOT NULL CHECK (period IN ('daily', 'weekly')),
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  starts_on DATE NOT NULL,
  mission_id TEXT REFERENCES missions (id) ON DELETE SET NULL,
  -- XP for a clear; null: the period's default in mission_set_rewards
  xp INTEGER CHECK (xp BETWEEN 0 AND 10000),
  -- local: from the player's own midnight; utc: from midnight UTC
  live_at TEXT NOT NULL DEFAULT 'local' CHECK (live_at IN ('local', 'utc')),
  updated_by TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (period, difficulty, starts_on)
);
CREATE INDEX mission_slots_mission_idx ON mission_slots (mission_id);

-- Who played a slot's mission while it was theirs (a finished game, test runs left out), and their clear
CREATE TABLE mission_slot_plays (
  period TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  starts_on DATE NOT NULL,
  user_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  played_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cleared_at TIMESTAMPTZ,
  session_id TEXT REFERENCES game_sessions (id) ON DELETE SET NULL,
  time_ms INTEGER,
  darts INTEGER,
  xp INTEGER,
  PRIMARY KEY (period, difficulty, starts_on, user_id),
  FOREIGN KEY (period, difficulty, starts_on) REFERENCES mission_slots (period, difficulty, starts_on) ON DELETE CASCADE
);
CREATE INDEX mission_slot_plays_user_idx ON mission_slot_plays (user_id, cleared_at);

-- The XP a clear pays by default, and the bonus for clearing all three of a period
CREATE TABLE mission_set_rewards (
  period TEXT PRIMARY KEY CHECK (period IN ('daily', 'weekly')),
  easy INTEGER NOT NULL CHECK (easy BETWEEN 0 AND 10000),
  medium INTEGER NOT NULL CHECK (medium BETWEEN 0 AND 10000),
  hard INTEGER NOT NULL CHECK (hard BETWEEN 0 AND 10000),
  bonus INTEGER NOT NULL CHECK (bonus BETWEEN 0 AND 10000)
);
INSERT INTO mission_set_rewards VALUES ('daily', 30, 60, 120, 100), ('weekly', 150, 300, 600, 500);
