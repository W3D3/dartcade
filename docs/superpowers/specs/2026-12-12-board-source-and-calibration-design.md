# Board source and camera calibration from the app (#846)

After #844 a bridge scores from its own cameras only when someone edits `bridge.toml` and calibrates with
`dartcade-vision-station` on the machine. This design moves both steps into dartcade: the owner picks the
board's source in its settings and calibrates the cameras on one page, and nobody opens a shell.

Scope: the bridge, the protocol, the backend API, and the source setting. The Calibration tab and the
Calibrate page are worker 263's (PR C, on mocked answers today); they swap their mocks for the API below.
Camera choice, frame rate and exposure are #847. Camera health and recalibration prompts are #848.

## Who owns what

- **The bridge owns the source and the calibration.** The source lives in `bridge.toml` (`source = "…"`), as
  today. The calibration lives in `vision.json` next to it, as today. The backend stores neither: the bridge
  reports its source in `bridge.hello.source` (#844), and the calibration's state is asked for when the page
  opens. One source of truth per fact, and a bridge edited by hand stays right.
- **The backend relays.** Like `bm.request`, it never reaches the board's network itself.

## Protocol (`schema/adbridge-v1.json`, additive)

`x-adbridge-level` goes from 2 to 3: "3: bridge.source, vision.request". The backend sends neither to a
bridge below level 3 and answers 409 `update the bridge` instead. A level 3 bridge asks nothing new of the
server, so `bridge/compat.json`'s `min_server_level` stays.

- `bridge.source` (backend → bridge) `{ id, source: "board-manager" | "cameras" }`, answered by
  `bridge.source.result` `{ id, error? }`. Same request/response shape as `bm.request`.
- `vision.request` (backend → bridge) `{ id, op, cam?, twenty? }`, answered by `vision.response`
  `{ id, status, error?, image?, state? }`. `status` is HTTP-like (200, 409, 422, 503).
  - `state`: the cameras and their calibration (`VisionState` below).
  - `frame` (`cam`): that camera's newest raw frame as a JPEG (`image`, base64).
  - `calibrate` (`cam`, `twenty: {x, y}` in frame pixels): fit that camera from a click on the single 20.
    422 with `error` when dartcade-vision can't find the board.
  - `fit`: Fit board. Measures the rings across every camera and refits each to them. 409 until every
    camera is calibrated; 422 when it refuses.
  - `done`: the owner left the page: scoring resumes with the new calibration.
- `VisionState`: `{ calibrating, rings: {bull50, bull25, single, treble, outer} | null, cameras: [{ input,
  width, height, calibrated, error_px?, error_mm?, edges?, wires? }] }`. `wires` is the board's wires in
  that camera's frame, as polylines in frame pixels (the six circles, the twenty radial wires), so the page
  only draws lines and never does homography maths.

## Bridge

- **The calibration handlers are dartcade-vision's.** The camera source builds a `station.Station` on its
  own cameras (never `Run`: the station's tracker and records stay idle) and answers each `vision.request`
  op by calling the station's own route through its `http.Handler` (`GET /cam/{i}`, `POST
  /api/autocalibrate`, `POST /api/fit-board`, `GET /api/state`). An op is a fixed route, so the backend can
  call nothing else on the station (no labels, no reset). The station saves `vision.json`; recalibrating
  replaces it.
- **The camera source starts without a calibration.** Today it fails without `vision.json`. Now it opens
  the cameras at the station's default size (1280x720, #847 makes it a choice) and scores nothing until
  every camera is calibrated.
- **Throws aren't counted while calibrating** (the artboard's promise). The first `calibrate` or `fit`
  pauses the tracker. `done`, or 10 minutes without an op, reloads `vision.json` and starts a fresh tracker
  on it. The tracker reloads in place: the cameras stay open, no reconnect.
- **Switching the source.** On `bridge.source` the bridge first checks the new source can run here (the
  cameras: a camera, the dartcade-vision binary, the service may reach them; Board Manager: `board_url` set
  and answering). It refuses when `--source` or `DARTCADE_SOURCE` pins the source, since `bridge.toml` would
  not win. Then it writes `source` into `bridge.toml`, answers, and restarts its run in-process: the old
  source stops (cameras released, Board Manager socket closed), the new one starts, and the bridge
  reconnects with the new `hello.source`. A refused switch changes nothing, so a typo can't take the board
  offline.

## Backend API (`schema/api-v1.yaml`), owner only, behind `boards.vision.enabled`

| Route                                                                   | Bridge message         | Answer                                                                  |
| ----------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------- |
| `PUT /api/boards/{id}/source` `{source}`                                | `bridge.source`        | 204; 409 `{error}` (offline, too old, refused with the bridge's reason) |
| `GET /api/boards/{id}/vision`                                           | `vision.request state` | `VisionState`; 409 when the board isn't on its cameras                  |
| `GET /api/boards/{id}/vision/cameras/{i}/frame`                         | `frame`                | `image/jpeg`, `Cache-Control: no-store`                                 |
| `POST /api/boards/{id}/vision/cameras/{i}/calibrate` `{twenty: {x, y}}` | `calibrate`            | the camera's state with its wires; 422 `{error}`                        |
| `POST /api/boards/{id}/vision/fit`                                      | `fit`                  | `VisionState`; 409 / 422 `{error}`                                      |
| `POST /api/boards/{id}/vision/done`                                     | `done`                 | 204                                                                     |

`Board.source` (`board-manager`, `cameras`, or null for a bridge that is offline) comes from the live
connection's hello; `Board.detection` (#852) maps from it.

## UI in this PR

The source choice in the board's settings: Board Manager or the bridge's cameras, behind the flag, shown
for a level 3 bridge. Choosing the cameras while they are not calibrated opens the Calibrate page.

## Not done here

- The Calibration tab and the Calibrate page (worker 263, PR C).
- The camera list, frame rate and locked exposure (#847); drift and recalibration prompts (#848).
- Calibrating by five clicks by hand (the station's `/api/calibrate`): the design has one click per camera.
