-- Achievements whose counting rule changed and were recounted from the games already counted (a
-- one-off at startup, AchievementsService.recount); a row means that id's counts are current.
CREATE TABLE achievement_recounts (
  achievement_id TEXT PRIMARY KEY,
  done_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
