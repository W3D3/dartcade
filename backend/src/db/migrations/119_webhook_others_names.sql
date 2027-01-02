-- A webhook sends other players' names only when its owner turns this on (off by default): off,
-- every seat but the owner's goes as "Seat N" (docs/superpowers/specs/2026-12-26-webhooks-design.md).
ALTER TABLE webhooks ADD COLUMN others_names BOOLEAN NOT NULL DEFAULT false;
