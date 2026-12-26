-- Minigolf course ratings (flag minigolf.ratings.enabled): 1 to 5 stars, one per player and course,
-- changed in place. Only a player who finished a game on the course may rate it (checked when they
-- rate); a rating counts only while such a game still stands, so invalidating, restoring or deleting
-- a game moves the averages without a hook, and a deleted account or course takes its rows along.
CREATE TABLE minigolf_course_ratings (
  course_id TEXT NOT NULL REFERENCES minigolf_courses (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  stars SMALLINT NOT NULL CHECK (stars BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (course_id, user_id)
);
CREATE INDEX minigolf_course_ratings_user ON minigolf_course_ratings (user_id);

-- The finished, valid Minigolf games per course: the rating rule's lookup.
CREATE INDEX game_sessions_minigolf_course ON game_sessions ((config->>'course'))
  WHERE game_id = 'minigolf' AND status = 'finished' AND invalidated_at IS NULL;

-- The ratings that count: their player still has a finished, valid game on the course.
-- db/minigolfRatings.ts finishedOn is the same rule for one player.
CREATE VIEW minigolf_counted_ratings AS
SELECT r.course_id, r.user_id, r.stars
FROM minigolf_course_ratings r
WHERE EXISTS (
  SELECT 1 FROM game_sessions g JOIN game_players p ON p.session_id = g.id
  WHERE g.game_id = 'minigolf' AND g.status = 'finished' AND g.invalidated_at IS NULL
    AND g.config->>'course' = r.course_id AND p.user_id = r.user_id
);
