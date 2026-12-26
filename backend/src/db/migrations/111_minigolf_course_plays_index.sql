-- The course picker and Browse count and sort by the games started on each course, and find the ones a player played.
CREATE INDEX game_sessions_minigolf_course_idx ON game_sessions ((config ->> 'course')) WHERE game_id = 'minigolf';
