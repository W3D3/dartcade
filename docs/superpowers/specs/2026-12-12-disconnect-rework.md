# When a game waits for a player

Owner report (2026-12-12): playing at a board connected to another account, the match screen
said the player was disconnected as soon as their own phone went offline, although the board
kept scoring them.

## Findings

A running game decided "disconnected" in two places, with two different rules:

| Consumer                                                                                        | Rule before                                                                     | Where                                                                                           |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Match screen: "Paused · waiting for X", the waiting card with Abort, a seat's "connection lost" | the seat's controller has no socket of this game open (bots excepted)           | `seatViews` in `backend/src/session/engine.ts` (`controllerConnected`), read by `lib/remote.ts` |
| Ranked forfeit after `DISCONNECT_SECONDS`                                                       | the controller has no socket open **and** none of their seats' boards is online | `armPresence` in `backend/src/session/rankedTimers.ts`                                          |

A lobby seat's controller is the player themselves (`controllerOf` in `lobby/rules.ts`), wherever
the board they throw at belongs. So a player at a friend's board, phone off, was "disconnected" on
every screen while the friend's bridge kept delivering their darts, and the ranked timer, which
already counted the board, rightly never forfeited them.

Other presence checks are not in a running game and stay as they are: the lobby's online/away dots
and its ready gate (before the start), friends presence (`/ws/me`), and the tournament runner's
"both players online" check before it starts a match.

## Decision

One rule, `seatPresent` in `backend/src/shared/seatPresence.ts`: a seat is present while something
can throw for it.

- A bot: the server throws.
- Its board's bridge is online: the board scores, whoever's account it is on and whether the
  player's screen is open or not (scenarios: own board, another account's board, a remote game with
  a board per player).
- Its controller has the game open: needed only when the darts come by hand (a seat with no board,
  or one whose board went offline).

The game waits for a seat only when none of these is there. The snapshot carries the verdict as
`SeatInfo.present` (was `controllerConnected`, renamed because it no longer means only that), and
`disconnectedAt` is set only for a seat that is not present. The match screen, the seat lines and
the ranked disconnect timer all read `seatPresent`.

What a present seat without its controller's screen can't do: corrections, Undo and Next player by
hand need someone with the game open. They are optional while the board scores (takeout ends the
visit), so they don't hold the game.

## Ranked

Nothing changes. The ranked timer already treated a player with an online board as present; it now
calls the shared rule, which gives the same answer for every seat. A player who really left (no
screen open and no online board) still forfeits after `DISCONNECT_SECONDS` (120 s), and coming back
still cancels the timer. A player whose board stays online can't be forfeited by the presence timer
today either; the visit clock and its reserve still forfeit a seat that doesn't throw.

## Grace and reconnect

Unchanged: the waiting card counts from the time the controller's last game socket closed
(`BrowserConnections.disconnectedAt`). When a board drops after the screen closed, the count starts
at the screen's close, not the board's, as the bridge's drop time isn't kept.

## Tests

`shared/seatPresence.test.ts` (the rule per scenario), `session/engine.test.ts` ("remote states in
the snapshot": another account's board, the board going offline, coming back, manual entry),
`session/rankedTimers.test.ts` (grace, reconnect, board online).
