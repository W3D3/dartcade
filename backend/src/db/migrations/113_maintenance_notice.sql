-- The maintenance notice an admin posts for every user (admin page #/admin/maintenance): at most
-- one, so the table holds one row or none. Clearing it deletes the row.
CREATE TABLE maintenance_notice (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  message TEXT NOT NULL,
  tone TEXT NOT NULL CHECK (tone IN ('info', 'warning')),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  updated_by TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
