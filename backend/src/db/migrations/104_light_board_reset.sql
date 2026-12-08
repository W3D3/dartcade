-- Resetting the board after a light change (shared/lights/reset.ts): the board's master switch, on by default, and the
-- built-in profile's overrides now hold more than the on/off switch of an effect, so each becomes an object.
ALTER TABLE boards ADD COLUMN light_reset BOOLEAN NOT NULL DEFAULT true;

UPDATE boards
SET light_effect_overrides = (
  SELECT jsonb_object_agg(key, jsonb_build_object('enabled', value)) FROM jsonb_each(light_effect_overrides)
)
WHERE light_effect_overrides IS NOT NULL;
