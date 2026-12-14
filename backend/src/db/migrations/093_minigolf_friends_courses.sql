-- Friends-only user courses (Create page, P2): a player's published course that only they and their
-- accepted friends see. A hole stays no more visible than the courses using it.
ALTER TABLE minigolf_courses DROP CONSTRAINT minigolf_courses_visibility_check;
ALTER TABLE minigolf_courses
  ADD CONSTRAINT minigolf_courses_visibility_check CHECK (visibility IN ('official', 'private', 'friends', 'public'));
