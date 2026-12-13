-- A shared game or leg (docs/superpowers/specs/2026-12-13-chat-sharing-and-groups.md) replaces the
-- match card: its preview is made when it is sent. No client ever sent a match card, so they go.
DELETE FROM chat_messages WHERE kind = 'match';
ALTER TABLE chat_messages DROP CONSTRAINT chat_messages_kind_check;
ALTER TABLE chat_messages ADD CONSTRAINT chat_messages_kind_check CHECK (kind IN ('text', 'system', 'share', 'invite'));
-- Who may open a shared game (sharedWith), and its status when a thread is read
CREATE INDEX chat_messages_share_game_idx ON chat_messages ((data->>'gameId')) WHERE kind = 'share';
