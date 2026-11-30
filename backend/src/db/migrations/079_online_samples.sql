-- How many accounts were online over time, for the admin Activity page (backend/src/db/onlineSamples.ts).
-- Counts only: no account is stored. One row a minute (14 days), then one row per hour (2 years).
CREATE TABLE online_samples (
  sampled_at TIMESTAMPTZ PRIMARY KEY,
  online INTEGER NOT NULL,
  in_game INTEGER NOT NULL,
  queue INTEGER NOT NULL
);

CREATE TABLE online_hourly (
  hour TIMESTAMPTZ PRIMARY KEY,
  samples INTEGER NOT NULL,
  online_min INTEGER NOT NULL,
  online_avg DOUBLE PRECISION NOT NULL,
  online_max INTEGER NOT NULL,
  in_game_avg DOUBLE PRECISION NOT NULL,
  in_game_max INTEGER NOT NULL,
  queue_max INTEGER NOT NULL
);
