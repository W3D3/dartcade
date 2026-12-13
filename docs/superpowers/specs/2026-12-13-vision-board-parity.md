# Camera boards work like Board Manager boards

Owner report, 2026-12-13, on a Pi scoring from the bridge's own cameras (`source = "cameras"`):

1. The board menu says "Board Manager not reachable".
2. Camera boards should have Start, Stop, Reset and Calibrate like Autodarts boards.
3. Big screen did not show up on the camera setup.

## Why the board menu says "Board Manager not reachable"

Every board status in the app comes from one call: the backend sends the bridge a `bm.request`
with op `state` (`askBoard` in `backend/src/boards/bmState.ts`), the bridge answers with a
`bm.response`. The camera source answers every `bm.request` with an error ("no Board Manager on
the camera source", `bridge/cmd/bridge/cameras.go`), so:

- the status poll (`GET /api/boards/{id}/status`) answers 502, which the SPA shows as
  "Board Manager not reachable" (`polledStatus` in `lib/boardStatus.ts`): the in-game board menu
  (`BoardStatusPanel.svelte`) and its dot;
- Start, Stop, Reset and Calibrate fail with "The Board Manager did not do it";
- Start with the game (`boards/autoStart.ts`) and Reset on next player (`boards/resetOnNext.ts`)
  fail quietly (logged);
- the big screen's header dot (`bigscreen/service.ts` polls `boardStatus`) stays unknown.

#856 patched only the Boards page: it stopped polling camera boards and shows a fixed "Running".

## Design: the board's source answers `bm.request`

`bm.request` is the backend's only way to ask a board for its state or give it a command, and every
caller above already goes through `askBoard`. So the fix is in one place, the bridge: the camera
source answers the ops itself, in Board Manager's terms, and every caller works unchanged.

| op          | Board Manager              | Camera source                                                                                                                                                                                                 |
| ----------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `state`     | `GET /api/state`           | `Running`, `Takeout in progress` (the tracker's motion), `Calibrating` (a calibration paused scoring), `Setup` (a camera has no calibration yet), `Stopped`; `running` is false only when stopped             |
| `start`     | starts detection           | after a Stop: opens the cameras again and scores (an in-process restart, as a source switch does); otherwise nothing to do                                                                                    |
| `stop`      | stops detection            | stops scoring and closes the cameras, so another program can use them; kept across the bridge's in-process restarts, not across a restart of the bridge itself (as Board Manager starts again after a reboot) |
| `reset`     | forgets the darts it holds | forgets the open visit: a `visit.cleared` (`manual_reset`) when one is open, then a new tracker, which takes the darts in the board as the empty board                                                        |
| `calibrate` | its own calibration        | 409: the app opens the board's Calibration tab instead                                                                                                                                                        |
| `camera`    | a raw frame                | unchanged (error)                                                                                                                                                                                             |

Start and Stop restart the bridge's run, so the board drops off for a moment and reconnects, like a
source switch. A Start whose cameras don't open leaves the board stopped and logs why, rather than
restarting the bridge in a loop.

The protocol change is the meaning of an existing message, written into `BmRequestData`'s
description in `schema/adbridge-v1.json`. No new message, no level bump: a camera bridge from before
this change keeps answering with an error, as now. The ops already exist, so no types change.

### The app

- `lib/boardStatus.ts` is the one place that turns a board and its last poll into what the app
  shows (`boardStatusOf`), and says a failed poll or command in the board's own words: "Cameras not
  reachable" and "The cameras did not do it" on a camera board. `bmReachable` (Board Manager's link)
  only counts on a Board Manager board.
- The board menu (`BoardStatusPanel.svelte`) and the Boards page (`BoardsSection.svelte`) poll
  every board, camera boards too (#856's fixed "Running" goes), and show the same four buttons.
  Calibrate on a camera board opens the Calibration tab (the Boards page's calibrate flow for every
  camera, the board menu links there); without `boards.vision.enabled` there is no Calibration tab,
  so it is hidden.
- The backend needs no change: no new route, and Board Manager boards behave as before.

## Big screen on a camera board

Nothing in the app hides Big screen by source: the Boards page shows the Big screen card for a
camera board (on the dev stack the "Pi cameras" board has it switched off, the default), and the
board menu offers Start big screen once it is on. What the big screen needs is the bridge's helper
in the desktop session, which `bridge install` registers. On Linux the camera source runs as that
service, so the install sets the helper up as for Board Manager. On macOS and Windows the camera
source can't run as a service (#849): the bridge runs in the desktop session (`dartcade-bridge
--source cameras`), so no install ran and no helper exists, and Big screen can never start there.

Fix: a bridge running in the foreground on the camera source, off Linux, runs the helper itself in
the same process. No autostart helper exists there (uninstall removes it), so two helpers never
take turns replacing each other.

## Not done

- No `boards.vision.enabled` check on the backend's board routes: no route is new, and a camera
  board exists only where the source was switched (behind the flag) or set on the bridge's machine.
- A camera that stops still ends the bridge's run (the service starts it again), as before.
