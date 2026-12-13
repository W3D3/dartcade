-- Training data from camera boards (docs/superpowers/specs/2026-12-13-vision-training-export.md):
-- a sample is a Board Manager dart's warped JPEG stills, or a camera board's own frames cut to the
-- board (PNG, up to six cameras) with what dartcade-vision needs to read them (vision).
ALTER TABLE dart_samples ADD COLUMN source TEXT NOT NULL DEFAULT 'board-manager' CHECK (source IN ('board-manager', 'cameras'));
ALTER TABLE dart_samples ALTER COLUMN source DROP DEFAULT;
-- cameras only: index, at, each camera's input, crop and homography, rings, calibrated_at, detected, versions
ALTER TABLE dart_samples ADD COLUMN vision JSONB;
ALTER TABLE dart_samples ADD CONSTRAINT dart_samples_vision CHECK ((source = 'cameras') = (vision IS NOT NULL));

ALTER TABLE dart_sample_stills RENAME COLUMN jpeg TO image;
ALTER TABLE dart_sample_stills DROP CONSTRAINT dart_sample_stills_cam_check;
ALTER TABLE dart_sample_stills ADD CONSTRAINT dart_sample_stills_cam_check CHECK (cam BETWEEN 0 AND 5);
