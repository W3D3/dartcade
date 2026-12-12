# Board settings redesign for our own detection

Source: the Dartcade Platform Design canvas, page `settings-boards` (artboards Boards, Boards-Calibration,
Boards-Calibrate, Boards-Calibrate-Fitted, Boards-Single-Offline, Mobile-Boards, Mobile-Boards-Full,
Mobile-Boards-Empty, Mobile-Boards-Single-Offline, Tablet-Boards, Tablet-Boards-Empty,
Tablet-Boards-Single-Offline, Settings-Boards-Empty, Bridge-Install, Pair-*, Onboarding-NoBoard; notes `sb-vision`
and `sb-cal`). Compared with `lib/components/boards/BoardsSection.svelte` and its siblings on main.

## What the bridge and backend know today

- The bridge picks its source (`board_manager` or `cameras`) from `bridge.toml` at startup (#844). It does not
  tell the backend which one it uses, and `bridge.diagnostics` stays empty for the camera source.
- There is no calibration exchange, no per-camera fit or drift, and no camera health over the connection. These
  are #846 (source and calibration from the UI), #847 (camera choice) and #848 (health and recalibration).
- `game_sessions.board_db_id` and `game_players.board_db_id` record where each game was played.

## Gaps, screen by screen

### Board header (Boards, Tablet-Boards, Mobile-Boards)

| Canvas                                                                                     | App today                           | Gap                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cells Detection · Bridge · Latency · Games here                                            | Board Manager · Bridge · Games here | Board Manager cell becomes **Detection** (Autodarts with the Board Manager link and version, or Dartcade Vision with its mark). **Latency** cell with a SOON pill. **Games here** shows `—`: needs a count from the API. |
| Tab bar Overview · Calibration (warning chip "1 camera") and a "Dartcade Vision board" tag | none                                | Tabs for Vision boards only (`sb-cal`: Autodarts boards have no Calibration tab).                                                                                                                                        |
| No Start / Stop / Reset / Calibrate row                                                    | four Board Manager controls         | Canvas drops them. They are the only way to drive Board Manager from the app, so they stay for Autodarts boards (owner to confirm).                                                                                      |

### Overview cards

| Canvas                                                                       | App today                      | Gap                                        |
| ---------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------ |
| Cameras card: "3 / 3 sending", **Calibration ›** link                        | Cameras card, "n / 3 sending"  | Calibration link (Vision boards).          |
| Offline: tiles say NO SIGNAL, aside "No images"                              | empty tiles, a line below      | NO SIGNAL tiles, "No images" aside.        |
| Live events, Lights, Game, Big screen, Pairing                               | same                           | Live events offline aside reads "Offline". |
| Phone order: header, Big screen, Game, Cameras, Live events, Lights, Pairing | desktop order stacked          | Phone and tablet order.                    |
| (not on canvas) Training images, Diagnostics                                 | DetectionCard, DiagnosticsCard | Kept: newer than the canvas, not cut.      |

### Calibration (Boards-Calibration, Boards-Calibrate, Boards-Calibrate-Fitted), Vision boards only

All new. Calibration tab: one picture per camera with the fitted wires on top (lime on the wires, amber when
drifted), Show calibration lines switch, Recalibrate all, a drift warning naming the camera, per-camera
Recalibrate, three-step how-to. Calibrate: camera strip with each camera's state, the live picture to click the
single 20 in, the fitted lines after the click, Click again, Save · done, "Throws aren't counted while you
calibrate". **Needs #846** (frames, click, fit, save) **and #848** (drift). Without them there is no data: build
behind `boards.vision.enabled` with the API shape the UI needs, screenshots from mocked answers.

### No board yet (Settings-Boards-Empty, Tablet-Boards-Empty, Mobile-Boards-Empty, Onboarding-NoBoard)

Copy and first call to action change to Install Dartcade Vision (NEW · RECOMMENDED card, What you need, "Already
using Autodarts? Keep your Board Manager"), benefits reworded, steps become install / copy code / enter it, code
field and keypad note stay. Vision is not released (#851), so the Vision-first copy sits behind the flag; with the
flag off the empty state stays Autodarts-first.

### Install the bridge (Bridge-Install)

New page `#/settings/boards/install` (today: the install part of the pairing dialog). Step 1 choose detection
(Vision recommended / Autodarts, `?detection=autodarts` preselects), step 2 OS tabs with download and the setup
command, step 3 pair with the code; What you need aside per choice. The app's one-command install token flow is
better than download + setup, so step 2 keeps our command per OS. The canvas's Raspberry Pi tab is the Linux
command; macOS stays (the canvas has none, the bridge supports it). Vision choice behind the flag.

### Pairing (Pair-*)

`PairBoardModal` already follows the code input and error specs. Copy: "Install the bridge with Dartcade Vision"
step once the flag is on. Pair-Success's toast matches.

## Backend pieces

- `Board.detection`: `autodarts` or `vision`. Always `autodarts` until the bridge reports its source (#846);
  the one place to change then is the API's mapper.
- `Board.games`: finished games played on the board.
- Flag `boards.vision.enabled` (admins by default): Vision copy, install choice, Calibration tab.

## Delivery

1. Board shell (no flag): Detection, Latency and Games here cells, `Board.games`, `Board.detection`, NO SIGNAL
   tiles, phone card order.
2. Vision onboarding (flag `boards.vision.enabled`): empty states, nav card, Install the bridge page.
3. Calibration (same flag): Overview · Calibration tabs, Calibration tab, Calibrate flow, on mocked data until
   #846/#848 define the exchange.
