-- Chat (docs/superpowers/specs/2026-12-08-chat-design.md): friends one to one, a lobby, a game's
-- players. A deleted account, lobby or game takes its chats with it.
CREATE TABLE chat_conversations (
  id              TEXT PRIMARY KEY,
  kind            TEXT NOT NULL CHECK (kind IN ('dm', 'lobby', 'game')),
  user_a          TEXT REFERENCES "user" (id) ON DELETE CASCADE,
  user_b          TEXT REFERENCES "user" (id) ON DELETE CASCADE,
  lobby_id        TEXT UNIQUE REFERENCES lobbies (id) ON DELETE CASCADE,
  game_session_id TEXT UNIQUE REFERENCES game_sessions (id) ON DELETE CASCADE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (kind = 'dm' AND user_a IS NOT NULL AND user_b IS NOT NULL AND user_a < user_b AND lobby_id IS NULL AND game_session_id IS NULL)
    OR (kind = 'lobby' AND user_a IS NULL AND user_b IS NULL AND lobby_id IS NOT NULL AND game_session_id IS NULL)
    OR (kind = 'game' AND user_a IS NULL AND user_b IS NULL AND lobby_id IS NULL AND game_session_id IS NOT NULL)
  ),
  UNIQUE (user_a, user_b)
);
CREATE INDEX chat_conversations_user_b_idx ON chat_conversations (user_b) WHERE kind = 'dm';

-- sender_id null: a system line (someone joined, the game changed). A removed message keeps its row,
-- without the text. client_id makes a retried send return the message it already made.
CREATE TABLE chat_messages (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES chat_conversations (id) ON DELETE CASCADE,
  sender_id       TEXT REFERENCES "user" (id) ON DELETE CASCADE,
  kind            TEXT NOT NULL CHECK (kind IN ('text', 'system', 'match', 'invite')),
  body            TEXT NOT NULL DEFAULT '' CHECK (char_length(body) <= 500),
  data            JSONB,
  client_id       TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at      TIMESTAMPTZ,
  deleted_by      TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  CHECK ((kind = 'system') = (sender_id IS NULL))
);
CREATE INDEX chat_messages_conversation_idx ON chat_messages (conversation_id, id);
CREATE UNIQUE INDEX chat_messages_client_idx ON chat_messages (sender_id, client_id) WHERE client_id IS NOT NULL;
CREATE INDEX chat_messages_created_idx ON chat_messages (created_at);

-- What each person last read in a conversation, and whether they muted it. Unread is counted, not kept.
CREATE TABLE chat_reads (
  conversation_id TEXT NOT NULL REFERENCES chat_conversations (id) ON DELETE CASCADE,
  user_id         TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  last_read_id    BIGINT NOT NULL DEFAULT 0,
  muted           BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX chat_reads_user_idx ON chat_reads (user_id);

CREATE TABLE chat_blocks (
  user_id         TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  blocked_user_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, blocked_user_id),
  CHECK (user_id <> blocked_user_id)
);
CREATE INDEX chat_blocks_blocked_idx ON chat_blocks (blocked_user_id);

-- A reported message is kept by the retention sweep until a moderator settled the report.
CREATE TABLE chat_reports (
  id          TEXT PRIMARY KEY,
  message_id  BIGINT NOT NULL REFERENCES chat_messages (id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  reason      TEXT NOT NULL CHECK (char_length(reason) <= 500),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  resolved_by TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  resolution  TEXT CHECK (resolution IN ('removed', 'dismissed')),
  UNIQUE (message_id, reporter_id),
  CHECK ((resolved_at IS NULL) = (resolution IS NULL))
);
CREATE INDEX chat_reports_open_idx ON chat_reports (created_at) WHERE resolved_at IS NULL;

-- Friends may message this user (Settings). Off: nobody starts or sends a DM to them.
ALTER TABLE "user" ADD COLUMN chat_messages BOOLEAN NOT NULL DEFAULT true;
