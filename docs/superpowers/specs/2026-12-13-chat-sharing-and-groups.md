# Chat: group chats and sharing games and legs

Builds on the chat design (`2026-12-08-chat-design.md`, migration `086`). Everything here is behind
`chat.friends.enabled`, like friends' DMs; no new flag.

## What the artboards ask for

| Artboard                                 | What it shows                                                                                                                                                                                                                                            | Where it lands              |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `Chat-Group-New`                         | New group in the chat list's header; a dialog: group name, Add friends (search, chips, "5 selected"), "Up to 20 people. Only your friends can be added; anyone in the group can add their own friends later.", Cancel / Create group                     | PR 1                        |
| `Chat-Group`                             | A group thread: header with the group's mark, name, "6 members · Max, Jonas, Mara, Lena, Tom and you", Invite the group to your lobby, Members, More; system lines "Max added Tom to the group"; the sender's name over each run of bubbles; quick chips | PR 1                        |
| `Chat`, `Chat-Phone`, `Chat-Drawer-Open` | The "Match shared" card: the sharer against the other side, the score, the rules line, the averages, Details ›                                                                                                                                           | PR 2                        |
| `Chat-Team`, `Chat-Team-Phone`           | Team chats made for every tournament team, a pinned next-match card, the organizer's line to all teams                                                                                                                                                   | Not built (owner to decide) |
| `Chat-Group`                             | An "In 4 / Out 1" tally under a message                                                                                                                                                                                                                  | Not built (owner to decide) |

## Group chats (PR 1)

### Data (migration `090`)

- `chat_conversations.kind` gains `group`; a group row has `name` (1 to 40 characters, cleaned
  like a message but on one line) and `created_by`, and none of `user_a`, `user_b`, `lobby_id`,
  `game_session_id`.
- `chat_members (conversation_id, user_id, added_by, created_at)`, primary key on the pair, an index
  on `user_id`. A group's members are its rows; nothing else decides them.
- Kept open for team chats: a later `team` kind is one more CHECK branch with a `team_id` (or a
  tournament entry) and the same `chat_members` rows. Kept open for the tally: a later message
  kind (`poll`) with its answers in `data` or its own table. Neither is in this migration.

### Rules

- Only friends: whoever creates a group or adds people adds only their own friends who accept
  messages (`user.chat_messages`) and have no block with them either way (`messageablePeers`).
- At most 20 members, the creator included (`CHAT_RULES.groupMax`). A name is required.
- Anyone in the group may add their own friends and rename it. Nobody removes anyone: you leave,
  or you block someone, which hides their lines from you (as in a lobby's chat). No roles; the
  artboards draw none.
- Leaving deletes your membership row and your read marker; the last one out deletes the group.
- Creating a group and adding people count against the same send rate as messages.
- Unread, mute and typing work as in any chat (`chat_reads` per member). No Seen in a group.
- System lines: `created` (by whom), `added` (whom, by whom), `left`, `renamed` (the new name).
  `ChatMessageData` gains `byName`.
- Reports and moderators' removals work unchanged; the report's chat title is the group's name.

### API

- `POST /api/chat/groups` `{ name, userIds }` → the new chat's summary.
- `POST /api/chat/{chatId}/members` `{ userIds }` → 204.
- `DELETE /api/chat/{chatId}/members/me` → 204 (leave).
- `PATCH /api/chat/{chatId}` `{ name }` → 204.
- `ChatSummary.kind` gains `group`; `ChatSummary.members` lists a group's members (null for other
  kinds), for the header and the Members list.

### SPA

- New group in the chat list's header opens `NewGroupDialog` (name, friends to pick with search,
  the 20 limit).
- The thread's header for a group: the group's mark (its initial), name, "N members · names and
  you", Invite the group to your lobby (invites every member who is your friend and not yet in
  your lobby, through the lobby's invite route), Members (a list with Add friends), More (Rename,
  Mute, Leave group).
- The sender's name above each run of bubbles (already in `ChatMessageItem`), system lines worded
  per event.

## Sharing a game or a leg (PR 2)

### Message

- Kind `share` replaces `match` (migration `091`: the CHECK changes and the old `match` rows are
  deleted; no client ever sent one, and pre-1.0 keeps no compat).
- `data`: `{ gameId, leg?, preview }`. `leg` is the leg's index (X01 only for now). `preview` is
  made by the server when it is sent, so a thread needs no request per card:
  - the game: `mode`, `config`, `finishedAt`, each seat's `name`, `userId`, `avatar`, `placement`,
    and the two numbers the card shows (`legsWon` and `average` for X01);
  - a leg: its winner's name and seat, darts, 3-dart average, checkout, and the positions of the
    winner's darts (drawn as dots on a small board).
- Read time adds `data.status`: `ok`, `invalidated` (a moderator invalidated it since) or `gone`
  (deleted), from a join on `game_sessions`. The card says "This game is no longer available" for
  `gone` and marks an invalidated game.

### Who may share and who may then see it

- The sender holds a seat in the game, it is finished and not invalidated (as today).
- Into a DM or a group only; a lobby's or match's chat refuses it.
- Sharing lets the chat's members open the game's details while the message exists and is not
  removed (`sharedWith`: a DM's two people or a group's members). Leaving the group ends it.
- The same send rate as messages.

### Deep link

`#/stats/history/<id>?leg=<n>` opens the details page on that leg (`hrefs.history(id, leg)`).

## Share entry points and picker (PR 3)

- A Share button on the game details page's header, on each X01 leg section, on history rows and
  on the win screen.
- `ShareDialog`: your DMs and groups you can send in, with search, one tap sends, a note that the
  people in that chat can then open the game.

## PRs

All against `main`, none stacked. PR 2 carries PR 1's commits (a group can receive a share) and
PR 3 carries PR 2's; each description says so, and each is rebased once the one before lands.
Migrations `090` and `091`, renumbered if another PR takes them first.

1. Group chats.
2. The share message: snapshot preview, leg card, `?leg` deep link.
3. Share buttons and the picker.

Screenshots in `docs/chat/` from `e2e/screenshots/` scenes on mocked answers.
