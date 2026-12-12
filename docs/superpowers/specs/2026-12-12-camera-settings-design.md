# Camera settings for the camera source (#847)

The camera source (#844) opens every camera it finds, at the calibration's frame size, 30 fps, with the
cameras' automatics on. A board owner needs to pick the cameras and their order, lower the frame rate on a
slow machine, and keep exposure and white balance still while the source runs. The bridge also needs
ffmpeg, which the install script only hints at.

## What changes for whom

- **Board owner** (flag `boards.vision.enabled`): a Camera settings card on a camera-source board. It lists the
  cameras the bridge sees (calibrated or not), lets the owner tick and order the ones to score with, pick
  a frame rate (15, 20, 25 or 30 fps offered, the bridge takes 5 to 60, as `camera_fps`) and a frame size, and turn the exposure lock on or off. Saving applies it on the bridge in a few
  seconds, without a restart, and the card shows what each camera's lock managed.
- **Self-hoster on a Pi**: `install-bridge.sh` installs ffmpeg with the system's package manager when it
  installs the service as root; otherwise it prints the command.
- **Everyone else**: nothing. Board Manager bridges never send the new message, older bridges and older
  backends ignore what they don't know.

## Who holds the settings

The bridge. They stay in `bridge.toml` (`cameras`, new `camera_fps`, new `camera_lock`), so a bridge without a
backend, a CLI run and the UI agree, and the backend needs no table or migration. The backend relays a change
and keeps the bridge's last report in memory, as it does for `motion.state` and `bridge.update.status`.

Frame size is a setting too (640x360, 960x540, 1280x720, 1920x1080; empty: the calibration's). Calibration is
made at one size and keyed by camera input (`vision.Calibration.For`), so after a size change the cameras
open uncalibrated and the owner calibrates them again (#846), as the card warns.

## Protocol (schema/adbridge-v1.json, additive)

Neither is an event: no envelope, never acked or stored.

- `cameras.configure`, backend to bridge: `{ cameras: string[], fps: 5..60, lock: boolean, size }`.
  `cameras` are inputs in scoring order; empty means every camera.
- `cameras.status`, bridge to backend, from the camera source only, on every connect and after each
  `cameras.configure`:
  `{ devices: [{ input, name, calibrated }], cameras: string[], fps, lock, size, locks: [{ input, summary }], error? }`.
  `cameras` is what the source runs with now. `error` says why the last `cameras.configure` was refused
  (nothing changed then).

The bridge refuses a list naming a camera it doesn't have, and refuses everything while a flag or a
`DARTCADE_CAMERA*` variable sets a camera key (those win over `bridge.toml`). A camera need not be calibrated
to be chosen: since #846 the source opens uncalibrated cameras, calibrates them from the app and scores once
every one is calibrated.

## Bridge

- No swap of its own: #846 already runs the bridge again in-process when the app switches the source (the
  run ends, `main` reloads `bridge.toml`, a new source opens the cameras). `cameras.configure` reuses that:
  the source checks the cameras against `vision.ListDevices`, writes `cameras`, `camera_fps`, `camera_size`
  and `camera_lock` with `setConfigKey`, and calls the same restart. The bridge reconnects in a second or
  two and its new source reports the settings in `cameras.status` on connect. A refusal (a camera it
  doesn't have or named twice, or pinned settings) writes nothing and reports why. Settings it kept that
  don't open (each camera must send a picture within 15 s) are written back to the previous ones and the
  bridge runs again on those, reporting why: a bad size never takes the board offline.
- Lock: 3 s after the cameras open (the station's settle time), `vision.LockSettings` per camera; `release`
  gives the automatics back before the next run opens the cameras. On by default for the camera source;
  Linux only, other systems report that the automatics stay on.
- `camera_size` decides the size the cameras open at, ahead of the calibration's; the cameras then score
  once they are calibrated at that size.

## Backend

- `boards/cameraStatus.ts`: the last `cameras.status` per board, in memory, cleared when the bridge drops.
- `GET /api/boards/{id}/cameras` (owner): the status, or `null` (no camera source, old bridge, offline).
- `PUT /api/boards/{id}/cameras` (owner, `boards.vision.enabled`): checks the body, sends `cameras.configure`,
  answers 202 (pending); 503 when the bridge is offline, 409 when it sent no status. The bridge's next
  `cameras.status` pushes a board refresh to the owner, as `bridge.update.status` does.

## Frontend

`lib/components/boards/CameraSettingsCard.svelte` and its model `lib/cameraSettings.ts`, mounted in the
Boards section for a board with a camera status, behind the flag. No artboard covers it (the canvas has
calibration, not camera choice), so it reuses the section's card, switch and button primitives. The
Calibration tab (#852's follow-up) may host it later.

## Not here

Calibration, the source switch (#846), camera health and drift (#848), other exposure
controls than the lock, shipping ffmpeg inside the bridge (the system package is smaller and maintained).
