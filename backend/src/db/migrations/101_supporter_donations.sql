-- Donations a provider's webhook reported (Ko-fi today, backend/src/supporters/), each giving the
-- Supporter badge once matched to an account. Kept for the badge and the admins' bookkeeping only:
-- the amount is never shown to players. `email` (lower case) is kept only while unmatched, so a donor
-- can still claim it; a matched row drops it. Unmatched rows go after 12 months (the 5-minute sweep),
-- matched ones with the account.
CREATE TABLE supporter_donations (
  id BIGSERIAL PRIMARY KEY,
  provider TEXT NOT NULL,
  external_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  email TEXT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  matched_user_id TEXT REFERENCES "user"(id) ON DELETE CASCADE,
  matched_at TIMESTAMPTZ,
  -- A webhook delivered twice records the donation once
  UNIQUE (provider, external_id)
);
CREATE INDEX supporter_donations_unmatched ON supporter_donations (email) WHERE matched_user_id IS NULL;

-- A signed-in player's claim of the donations made with an email: a one-time link mailed to it,
-- stored hashed, valid for an hour.
CREATE TABLE supporter_claims (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX supporter_claims_user ON supporter_claims (user_id, created_at);
