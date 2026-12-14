# Win sounds

A short sound when a leg is won and another when the match is won, on the match screen and on the
big screen. Each player can replace either one with an MP3 of their own, which counts toward the
same storage limit as their caller voice packs.

## When a sound plays

Both are read from two consecutive snapshots of the same game, beside the caller
(`lib/caller/snapshotCaller.ts`), so the match screen and the big screen decide them with the same
code.

- **Match won**: the game's `status` goes from `active` to `finished`. Not for an aborted or voided
  game, not when a seat forfeited (the game ended, nobody won it at the board), and not for the modes
  `UNCOUNTED` names (Dungeons & Darts plays its own victory and defeat music; a mission has no
  winner).
- **Leg won**: the legs played so far (`legsPlayed` in `shared/visitOutcome.ts`, X01 and Cricket, teams
  included) go up while the game is still running. The leg that ends the match plays the match
  sound only. A leg undone and won again doesn't play twice (one sound per leg number per game).

The sounds play for every leg and match won in the game on the screen, whoever won it, like the
caller's "Game shot". The match sound waits for the Finish (the `finished` snapshot), so it never
plays over the caller's "Game shot and the match" of the last dart.

## Whose sound plays

**The viewer's own, never anyone else's.** Each screen plays the sounds its own settings pick: on the
match screen the signed-in player's (their upload, else the built-in one), on the big screen the board
owner's (the kiosk settings it already reads). Nobody hears another player's upload, so an upload is
private to its owner's own playback, and there is nothing to moderate: no other user can fetch it
(`GET /api/me/win-sounds/{kind}` answers only for the signed-in owner). A remote opponent's sounds are
never played.

A big screen not signed in as its owner can't fetch the owner's upload (the same limit custom voice
packs have there) and plays the built-in sound instead.

## Built-in sounds

Synthesized in code with WebAudio oscillators in `lib/sounds.ts`, like the dart beeps: a short rising
three-note figure for a leg, a longer fanfare for the match. No audio file ships, so there is no
licence to track.

## Settings

Settings → Sounds gets a **Win sounds** card under Sound effects: that section is where the match's sounds
are switched and their volume set, and it applies at once like these do. (The Customise page's Sounds
tab picks a sound pack reward as part of a draft that is saved together, so it doesn't fit.)

- The storage the uploads share with the caller's voice packs, at the top of the card: "Uploads use X of
  50 MB", and under the bar what each kind takes, "Win sounds X MB · Caller voices Y MB" (both from the
  one `usageParts` helper behind `GET /api/voice-packs`). Settings → Caller keeps its bar of the same
  total, and links to Sounds for the win sounds.
- **Win sounds** switch (`winSounds`, account-wide in `ACCOUNT_KEYS`, on by default) and **Win volume**
  (`winVolume`, per device like the other volumes, 0.7).
- Two rows, Leg won and Match won: the sound in use (Built-in or the file's size), a preview button
  (`PreviewButton`), Upload MP3 (Replace once there is one) and Remove (back to the built-in).
- The match's settings drawer gets a **Wins** checkbox beside the dart sounds (every mode with a
  winner), to silence them mid-game on that device, like the other sound switches.

## Uploads

- One MP3 per kind (`leg` and `match`) per user; a new upload replaces the old one.
- At most 1 MB and 10 seconds. The bytes are sniffed, never the file name or content type: an
  MPEG-1 Layer III stream (`mp3Frames` in `caller/autodarts.ts`, the same frame reader the Autodarts
  cutter uses), its length counted from its frames. Anything else is refused with 400. No transcoding
  or trimming (the caller's pipeline doesn't either); the player trims silent edges when it plays.
- The limit is the voice packs' (`VOICE_STORAGE_LIMIT_MB`); `usageParts` in `caller/service.ts` is the
  one helper for used bytes (voice packs and win sounds), and `usage` their sum. A pack import and a sound upload are both
  refused with 413 when they don't fit, with the same message. Replacing a sound counts the new size
  only; removing it frees its bytes at once.
- Rate limited like the pack imports (`RATE.strict`).

## Storage

A new table, `user_sounds` (migration `102`): `(user_id, kind)` primary key, `mime`, `size`, `bytes`
(BYTEA), `created_at`; deleted with the account. Not the voice pack tables: those share clips across
users by hash and map them to caller keys, which a win sound has no use for, and a pack of one clip
would show up in the voice lists.

## API

In `api/winSounds.ts`, in `schema/api-v1.yaml`:

- `GET /api/me/win-sounds`: `{ leg, match }`, each `null` or `{ bytes, updatedAt }`.
- `PUT /api/me/win-sounds/{kind}`: body `audio/mpeg`, 201 with the sound, 400 not an MP3 or too long,
  413 too big or over the limit.
- `GET /api/me/win-sounds/{kind}`: the MP3 (private cache; the client adds `?v=<updatedAt>`).
- `DELETE /api/me/win-sounds/{kind}`: 204, 404 when there is none.

No feature flag: the sounds are on by default and the switch turns them off.

## Tests

- Backend: upload checks (not an MP3, too long, too big), one quota shared with voice packs both ways,
  replace and delete free the bytes, another user gets 404.
- Frontend: which sound plays for which snapshot step (leg, match, abort, forfeit, undo and win again,
  Dungeon), the switch and volume, the upload's file overriding the built-in, the settings card.
  No real audio: the player is a fake.
