-- A bot's own speed (bots/pacing.ts), chosen when it is added and editable in the lobby; it was a
-- per-game option before. Every bot gets 'normal'; a row is a bot exactly when it has both.
ALTER TABLE lobby_people ADD COLUMN bot_speed TEXT CHECK (bot_speed IN ('fast', 'normal', 'slow'));
UPDATE lobby_people SET bot_speed = 'normal' WHERE bot_level IS NOT NULL;
ALTER TABLE lobby_people ADD CONSTRAINT lobby_people_bot_speed CHECK ((bot_level IS NULL) = (bot_speed IS NULL));

ALTER TABLE game_players ADD COLUMN bot_speed TEXT CHECK (bot_speed IN ('fast', 'normal', 'slow'));
UPDATE game_players SET bot_speed = 'normal' WHERE bot_level IS NOT NULL;
ALTER TABLE game_players ADD CONSTRAINT game_players_bot_speed CHECK ((bot_level IS NULL) = (bot_speed IS NULL));
