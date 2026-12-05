-- What a WLED device lights. 'board': the board the cameras read, so it stays steady while darts are
-- thrown (a change in light makes Board Manager miss darts or see a takeout). 'ambient': the cameras
-- don't see it, every effect plays. Existing devices become board lights, the safe choice.
ALTER TABLE wled_devices ADD COLUMN role TEXT NOT NULL DEFAULT 'board' CHECK (role IN ('board', 'ambient'));
