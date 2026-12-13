-- Group chats (docs/superpowers/specs/2026-12-13-chat-sharing-and-groups.md): a name and the
-- members it holds, each added by a friend. A team chat later is one more kind on the same rows.
ALTER TABLE chat_conversations DROP CONSTRAINT chat_conversations_kind_check;
ALTER TABLE chat_conversations DROP CONSTRAINT chat_conversations_check;
ALTER TABLE chat_conversations
  ADD COLUMN name TEXT CHECK (char_length(name) BETWEEN 1 AND 40),
  ADD COLUMN created_by TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  ADD CONSTRAINT chat_conversations_kind_check CHECK (kind IN ('dm', 'lobby', 'game', 'group')),
  ADD CONSTRAINT chat_conversations_check CHECK (
    (kind = 'dm' AND user_a IS NOT NULL AND user_b IS NOT NULL AND user_a < user_b AND lobby_id IS NULL AND game_session_id IS NULL AND name IS NULL)
    OR (kind = 'lobby' AND user_a IS NULL AND user_b IS NULL AND lobby_id IS NOT NULL AND game_session_id IS NULL AND name IS NULL)
    OR (kind = 'game' AND user_a IS NULL AND user_b IS NULL AND lobby_id IS NULL AND game_session_id IS NOT NULL AND name IS NULL)
    OR (kind = 'group' AND user_a IS NULL AND user_b IS NULL AND lobby_id IS NULL AND game_session_id IS NULL AND name IS NOT NULL)
  );

CREATE TABLE chat_members (
  conversation_id TEXT NOT NULL REFERENCES chat_conversations (id) ON DELETE CASCADE,
  user_id         TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  added_by        TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX chat_members_user_idx ON chat_members (user_id);
