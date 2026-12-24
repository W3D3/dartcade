-- Board sharing (flag boards.sharing.enabled): an owner lets a friend play on a board. A row is the
-- share; the owner deletes it to revoke, the friend to leave, and unfriending deletes it too.
CREATE TABLE board_shares (
  board_id TEXT NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (board_id, user_id)
);
CREATE INDEX board_shares_user ON board_shares (user_id);
