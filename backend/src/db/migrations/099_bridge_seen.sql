-- What the admin Bridges page shows of a bridge that is offline: where its darts came from and the
-- adbridge level it said in its last hello, and when it was last connected (hello and disconnect).
ALTER TABLE boards
  ADD COLUMN bridge_source TEXT,
  ADD COLUMN bridge_level INTEGER,
  ADD COLUMN bridge_seen_at TIMESTAMPTZ;

-- Bridges connected at each minute's sample, for the Bridges page's online line; null before this.
ALTER TABLE online_samples ADD COLUMN bridges INTEGER;
