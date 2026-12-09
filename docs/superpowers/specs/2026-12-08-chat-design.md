# Chat

Players talk to each other: friends one to one, everyone in a lobby, and the players of a match
while it runs. Behind two flags, both admins only by default: `chat.friends.enabled` (friends'
chats, the Chats page, the drawer's Chats tab, the unread badge, chat toasts, invite and shared
game cards, the Settings switch) and `chat.ingame.enabled` (the lobby's and the match's chat).
Each works without the other. There is no master flag: the API answers while either is on and
the service checks the flag of each conversation's kind (`chatFlag`), so a lobby's members chat
without DMs and a friend's chat works without the lobby's. Blocks, reports and moderation work
under either, and the retention sweep runs whatever the flags say.

## What the artboards show

| Artboard                          | What it shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Chat`                            | The Chats page: a list (lobby chat first, then friends, newest first; unread count, typing…, "You: …" for your own last line, a search box) and the open thread. Under the list: "Only friends can message you. Lobby chats close when the lobby does. Chat settings". The thread header has the friend's presence line, Invite to lobby and a More menu: View profile, Mute this chat, Block, Report. A chats button with a red unread count sits next to the friends button in the side nav. |
| `Chat-Phone`                      | The thread full screen on a phone: Back, the friend, Invite, More.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `Chat-Drawer`, `Chat-Drawer-Open` | The friends drawer gets two tabs, Friends and Chats (each with a count). Chats is the same list as the page plus Open all chats; picking a friend opens the thread inside the drawer (Back to chats).                                                                                                                                                                                                                                                                                          |
| `Lobby-Chat`                      | A Lobby chat column on the lobby page: system lines (lobby created, joined, game changed, ready), messages with avatars and names, quick replies (Ready, One sec, Let's go, Good game), Mute lobby chat.                                                                                                                                                                                                                                                                                       |
| `Match-Chat`                      | The match screen with a Chat button (new count) in the header. Open, it is a small panel beside the board, never over it: the last lines, one-tap reactions (Nice shot!, Unlucky, Shot!, Good game) and a message box. "Darts keep counting while chat is open. It closes by itself after 10 s without typing."                                                                                                                                                                                |
| `Match-Chat-Phone`                | On a phone a new match message shows as a dismissable strip over the bottom (not over the board or the dart slots) with two reactions and Reply….                                                                                                                                                                                                                                                                                                                                              |

Every thread shows: day separators, grouped bubbles (own on the right in lime, the other's on the
left with an avatar), times, "Seen" under your last message once the friend read it, a typing
bubble, quick-reply chips, an emoji button and Send. Two card messages: **Match shared** (a game's
result with a Details link) and **lobby invite** ("You sent a lobby invite", the lobby, then "Lena
joined · 20:40" and Open lobby).

## Scopes

- **Friend DMs.** Only between friends. A thread stays readable after an unfriending, but nobody can
  send into it.
- **Lobby chat.** Everyone in the lobby. It opens with the lobby and closes with it.
- **Match chat.** Whoever may watch the game in `canWatchSession` (`session/access.ts`): the host,
  the seats' controllers and, for a lobby game, the lobby's members. Friends spectating from outside
  the lobby read nothing and send nothing (a stranger to the table shouldn't talk into it).
- No group threads: the artboards show none.

## Data model (migration `086_chat.sql`)

- `chat_conversations`: `id`, `kind` (`dm` | `lobby` | `game`), the two people of a DM
  (`user_a < user_b`, unique), or `lobby_id` / `game_session_id` (each unique). Deleted with either
  DM account, the lobby or the game.
- `chat_messages`: `id` (bigint identity, so "newer than what I read" is one comparison),
  `conversation_id`, `sender_id` (null for a system line), `kind` (`text` | `system` | `match` |
  `invite`), `body` (text, at most 500 characters), `data` (jsonb: the system event, the shared
  game's id, the invite's lobby and id), `client_id` (the sender's id for the message: a retry of
  the same send returns the first one), `created_at`, `deleted_at`/`deleted_by` (removed by a
  moderator: the body is cleared, the line shows "Message removed").
- `chat_reads`: per conversation and person, `last_read_id` and `muted`. Unread is counted, not
  stored: messages after `last_read_id`, not mine, not removed, not from someone I blocked.
- `chat_blocks`: who blocked whom.
- `chat_reports`: one per message and reporter, a reason, and how a moderator settled it.
- `user.chat_messages`: friends may message me (default on). Off, nobody can start or send a DM to
  you; lobby and match chat are unaffected (you can mute those).

## How it travels

Like everything else here, the sockets only push; changes go through REST.

- `GET /api/chat` lists your DMs (with a message) and your open lobby's chat, newest first, with
  unread counts and the last line. `PUT /api/chat/dm/{userId}` opens (creates) the DM with a friend.
  `GET /api/chat/lobby/{lobbyId}`, `GET /api/chat/game/{sessionId}` open those.
- `GET /api/chat/{id}/messages?before=` pages backwards, 50 at a time. `POST /api/chat/{id}/messages`
  sends. `POST /api/chat/{id}/read`, `/typing`, `PUT /api/chat/{id}/mute`.
- `POST /api/chat/messages/{id}/report`; `PUT`/`DELETE /api/chat/blocks/{userId}`, `GET /api/chat/blocks`.
- Everything new goes to the people of the conversation on `/ws/me` (every signed-in tab has one):
  `chat.message`, `chat.typing` (not stored; a client shows it for a few seconds), `chat.read` (DMs:
  for "Seen"), `chat.removed`. One channel for all three scopes, so the unread badge, the drawer and
  the toasts read one stream.

## Safety

- Plain text only. The client never renders HTML from a message; links show as text (no
  auto-linking for now: nothing on the artboards links). Emoji are just text.
- A message is trimmed, NFC-normalised, stripped of control characters except new lines, and
  refused when empty or over 500 characters.
- Rate limit per user: 20 messages in 30 seconds across all chats; the same text twice within 10
  seconds in one conversation is refused. Typing pushes at most once every 2 seconds.
- Block (DMs both ways, and the blocker no longer sees the blocked person's lobby and match lines),
  mute (no toast, no sound, not in the badge), report (a reason; at most one per message and
  reporter).
- Moderation: `#/admin/chat` for moderators and admins: open reports with the reported line and the
  lines around it, Remove message (audited `chat.remove`) or Dismiss (`chat.dismiss`). Reported
  messages are kept until the report is settled, whatever their age.
- No word filter: reports and blocks are the tool for now. A filter would need a word list per
  language that someone keeps up.

## Retention

The 5-minute sweep deletes: DM messages older than 90 days, lobby chats of lobbies closed more than
an hour ago, match chats of games that ended more than 7 days ago (invalidated and aborted games
the same). Never a message under an open report. A deleted account takes its messages, reports and
blocks with it (foreign keys): its DMs disappear for the other side too.

## Privacy and terms

The privacy text gets a row (chat messages: what, who sees them, how long, reports) and the terms an
acceptable-use line. The hosted deployment overrides the legal texts (`LEGAL_DIR`): its copy needs
the same sentences.

## Delivery

1. Backend: tables, API, pushes, moderation API, flag, privacy text, tests.
2. Chats page, drawer tabs, unread badge, toasts, Settings switch, admin reports page.
3. Lobby chat (with the system lines from the lobby's own events).
4. Match chat.

Each lands behind its flag: parts 1 and 2 `chat.friends.enabled`, 3 and 4 `chat.ingame.enabled`.
