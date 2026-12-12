# Camera health and recalibration prompts

Issue: https://github.com/W3D3/dartcade/issues/848. Builds on the camera source of
https://github.com/W3D3/dartcade/pull/844 (the bridge scores darts from its own cameras).

## Problem

On the camera source everything that goes wrong is only logged on the bridge: a camera that stopped, a
camera running behind, `dartcade-vision` failing to locate darts, a camera knocked since calibration. The
player sees darts that don't score and has no idea why.

## What the bridge can measure (dartcade-vision v0.1.1)

| Signal                    | Source                                                                                                                                                                                                            |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A camera's frames stopped | `Camera.Latest()` (newest frame and when it arrived), `Camera.Done()`/`Err()`                                                                                                                                     |
| A camera runs behind      | `Camera.Delay()` (how late its frames arrive, Linux only), and per scored dart which cameras saw it: `Tracker.OnChange`'s sightings (a camera missing from a scored dart's sightings was late or blind)           |
| Frame rate                | the shots the tracker gets per second (`Live` takes a shot only when every camera has a new frame, so this is the slowest camera's rate, the one that matters for scoring)                                        |
| Detector errors           | `Detector.Fail`                                                                                                                                                                                                   |
| Calibration and its fit   | `vision.json`: each camera's `errorMm`, the file's modification time                                                                                                                                              |
| Drift                     | `detect.Calibrate` with the camera's current homography refines it against the board's edges in a frame of the empty board. How far the refined fit moves board points, in millimetres on the board, is the drift |

Not measurable without a library change: a per-camera frame rate above the slowest camera's (the shots
never use more), so the per-camera numbers are delay, frame age and darts missed.

## Protocol: `camera.health` (bridge to backend, additive)

Like `bridge.diagnostics`: no envelope, never acked or stored. Sent by the camera source only (a Board
Manager bridge never sends it, an older backend ignores the unknown kind), on each connect, every 30 s, and at
once when a drift check finishes or a camera stops.

```json
{
  "kind": "camera.health",
  "data": {
    "sent_at": "2026-12-12T10:00:00Z",
    "fps": 29.4,
    "calibrated_at": "2026-12-03T18:20:00Z",
    "cameras": [
      {
        "index": 0,
        "input": "/dev/video0",
        "frame_age_ms": 31,
        "delay_ms": 84,
        "darts": 20,
        "unseen": 1,
        "fit_mm": 0.6,
        "drift": { "checked_at": "2026-12-12T09:58:00Z", "mm": 0.4 },
        "stopped": false
      }
    ],
    "detector": { "failures": 0, "last_error": "…", "last_error_at": "…" }
  }
}
```

- Separate from issue 847's `cameras.status` (the camera settings, sent when they change): health is a
  measurement sent every 30 s. `input` joins the two.
- `darts`/`unseen`: the last 20 scored darts, and how many of them this camera did not see.
- `drift`: the last check: `mm`, or `error` (why the edges could not be fitted, worded by dartcade-vision).
  Absent until the first check.
- The bridge only measures. What counts as behind or moved is decided in one place on the server.

## Drift check (bridge)

When the board comes to rest (a `stable` motion state) with no visit open (none since the last
`takeout.finished`), at most every 10 minutes; the first one soon after start. A knocked camera is itself
motion, so the check after it comes as soon as the board rests again. The check runs off the event loop and never twice at
once. For each camera: its newest frame, `detect.Calibrate(bin, {Frame, Homography: current}, rings, false)`,
then the drift is the largest distance, in board millimetres, between a set of board points (bull, and the
outer double wire every 18 degrees) and the same points mapped through the refined fit and back through the
current one. The calibration in use is not changed: recalibrating is the player's choice (issue 846's flow).
Recalibrating automatically from the refined fit is left out: a fit to the edges can lock onto the wrong wire
when the camera moved a lot, and then every dart scores wrong without anyone being told.

## Backend

- `backend/src/boards/cameraHealth.ts`: the latest report per board, in memory, cleared when the bridge
  drops (as `motionState`). On a change of any camera's verdict the owner gets the board-status push, so an
  open Boards page refetches.
- `backend/src/shared/cameraHealth.ts` (shared with the SPA): `cameraVerdict(cam)`:
  `stopped` (stopped, or no frame for 3 s), `moved` (drift over 1.5 mm, or the edges could not be fitted),
  `behind` (delay over 300 ms, or missed 3 or more of the last 20 darts), else `ok`; `healthLine(report)` the
  sentence ("Cameras OK", "Camera 2 is not responding", "Camera 3 may have moved: recalibrate it").
- `Board.cameraHealth` on `GET /api/boards` (camelCase `CameraHealth` in `schema/api-v1.yaml`, with
  each camera's `verdict`), null for a Board Manager bridge or offline. This is what the Calibration tab
  (board settings PR C) reads: per camera `verdict === 'moved'` is "Lines are off · camera may have moved",
  `calibratedAt` is "Calibrated 3 Dec", the tab chip counts the moved cameras.

## Frontend

Behind `boards.vision.enabled`: the Boards page's Cameras card shows the health line and, per camera, its
verdict under the tile (Recalibrate is issue 846's, so the moved line says what to do, not a button). The
Calibration tab itself is board settings PR C.

## Out of scope

Recalibration itself (issue 846), choosing cameras and frame rate (issue 847), the Calibration tab (board
settings PR C).
