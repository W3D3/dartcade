# Bridge vision: our own dart detection in the bridge

A board with cameras and no Autodarts Board Manager should still play Dartcade. The bridge reads
the cameras itself, finds each dart and sends the same adbridge events Board Manager's source
sends today. Board Manager stays a supported source; a board uses one or the other.

**Why now.** Autodarts' terms (autodarts.com/terms, section 3.8) restrict third-party software that
uses their interface, and give Autodarts an exclusive, perpetual licence to the camera images of
the board. So:

- **No other user's images, ever.** Nothing from another user's board in `dart_samples` trains,
  evaluates or ships with this. Autodarts' answers are never a label on their own. The detection
  lab's model weights and accuracy figures (`docs/detection-lab/RESULTS.md`) are not used either.
  The lab's code and geometry are our own work and are reused.
- **The owner's own board images, as a real-data benchmark.** The owner decided (2026-12-09) that
  the images of his own boards may be used. They were collected through the existing sample
  collection (`dart_samples`, phase 1 of the detection epic) with his consent, and he corrected
  and visually verified the dart placements. Only darts he corrected or confirmed are gold labels.
  They measure the classical detector on real photographs (stage 2). They come from one person's
  boards in one room, so they support no claim about other boards, cameras or lighting. They may
  join a training set later, only together with data from opted-in users captured by the new
  pipeline. They stay outside git; nothing derived from them that identifies anyone goes into the
  repository.
- **Our own captures**: frames taken by Dartcade software straight from the cameras with the
  owner's consent (his board with Board Manager stopped, test rigs), synthetic renders as the
  bootstrap, and later volunteers who opt in.
- **No reverse engineering** of Autodarts software, algorithms or UI. Public computer-vision
  methods only, cited below.

Status: design, a foundation (`bridge/internal/vision`), the real-data benchmark and a prototype
(`bridge vision`: capture, a calibration page, live darts) to try on the owner's board. None of it
runs in a normal bridge or sends anything to the backend.

## Goals and non-goals

Goals:

1. A board with 1 to 3 USB cameras and no Board Manager produces `dart.detected` (segment, bed,
   number, multiplier, coords, polar), `visit.opened`, `takeout.started`/`finished`,
   `visit.cleared`, `board.status`, `motion.state` and `camera.still`, so the backend and SPA need no
   change to play.
2. One `Source` interface, two sources: Board Manager (today's code) and the cameras. Chosen per
   bridge in its config.
3. Calibration a player can do alone in the web app, with an accuracy readout.
4. A path to our own dataset with explicit consent, and nothing leaving the device by default.

Non-goals for v1:

- Beating Board Manager's accuracy. v1 must be playable and honest about its confidence; the
  player corrects darts as today.
- Locked exposure and white balance on Windows and macOS (ffmpeg can't set them there).
- A learned model, unless real data shows the classical pipeline can't reach a playable rate.
- Running both sources at once on one board (they would fight over the cameras).

## Where it sits

```
                       ┌──────────── bmSource (today) ────────────┐
Board Manager ──WS──▶  │ bm.Client → differ.Process               │
                       └──────────────────────────────────────────┘ ─▶ []differ.Event ─▶ transport ─▶ backend
USB cameras ──V4L2──▶  ┌──────────── CameraSource (new) ──────────┐
                       │ Shots → Tracker(Detector) → events       │
                       └──────────────────────────────────────────┘
```

`vision.Source` is `Run(ctx, out chan<- []differ.Event) error`, the seam `cmd/bridge` already had:
`runDiffer` was the only sender on the event channel. It is now `bmSource`, unchanged. Everything
after the channel (transport, seq/ack, telemetry, stills trigger) is shared.

Board Manager is threaded through more than the events, and the camera source needs its own answer
for each:

| Today (Board Manager)                                         | Camera source                                                                                                           |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `client.Init`: board id, BM version, camera count             | board id from the bridge's state dir; `bm_version` empty; cameras from the config                                       |
| `bm.request` relay: status, start, stop, reset, calibrate     | the bridge answers them itself (start/stop the pipeline, reset the visit, open calibration)                             |
| `camera.Fetcher`: warped stills from BM's HTTP API            | the bridge warps its own frames with each camera's homography (the compositor's maps already do the per-pixel work)     |
| `bm.frame` per batch, whose seq is every event's `source_seq` | a frame event per batch (`bm.frame` with a camera payload, or a new `vision.frame`: schema decision in the detector PR) |
| `bm.link` up/down, `bm_up` in the hello                       | cameras up/down (all opened, frames arriving)                                                                           |
| `motion.state`                                                | from the tracker: stable, dart (settling), hand, takeout                                                                |
| `bridge.diagnostics` flavour                                  | a new flavour `camera` with the cameras' names, modes and frame rates                                                   |

## Hardware

The owner's board (read-only inspection, 2026-12-09): Raspberry Pi 5, 8 GB, Debian 12 bookworm,
kernel 6.12 aarch64, four cores. Three Microdia USB cameras (`0c45:1915`, UVC), on two USB buses.
They offer **MJPEG only**: 1280×720, 800×600 and 640×480. Their UVC descriptors list manual
auto-exposure mode, white balance temperature and its auto switch, so exposure and white balance
can be locked.

Targets: Raspberry Pi 4 and 5 (arm64) and x86-64 desktops, 1 to 3 cameras. The rigs sold for
Autodarts mostly use the same class of UVC camera.

## Capture

Options, for a bridge that is built with `CGO_ENABLED=0` for five OS/arch pairs
(`.github/workflows/release.yml`):

| Option                                                              | Linux | Windows/macOS | Static build | Notes                                                                                                                           |
| ------------------------------------------------------------------- | ----- | ------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Raw V4L2 ioctls with `golang.org/x/sys/unix` (already a dependency) | yes   | no            | yes          | about 300 lines: QUERYCAP, S_FMT, REQBUFS, mmap, QBUF/DQBUF, STREAMON, S_CTRL. Full control of exposure and white balance       |
| `github.com/vladimirvivien/go4vl` (MIT)                             | yes   | no            | **no**       | uses cgo (three files `import "C"`), so it breaks the static release builds                                                     |
| ffmpeg subprocess (`-f v4l2`, `dshow`, `avfoundation`)              | yes   | yes           | yes          | a ~80 MB dependency the user installs; control of camera settings differs per OS; good as a fallback and for recording datasets |
| GStreamer / libcamera                                               | yes   | partly        | no           | libcamera is for CSI cameras, not UVC; GStreamer needs cgo or a subprocess                                                      |

**Chosen: an ffmpeg subprocess per camera on every OS, from the start** (the owner's call: cross
platform from day one). ffmpeg opens the camera (`v4l2`, `dshow`, `avfoundation`), decodes the
MJPEG with its own fast decoder and writes raw grayscale frames to the bridge, which reads them
from a pipe (`vision.OpenCamera`). The bridge stays static and cgo-free on all five builds, and the
decoding cost is ffmpeg's, not Go's `image/jpeg`. The price is that ffmpeg must be installed (it is
on Raspberry Pi OS; Windows and macOS users install it). Raw V4L2 ioctls remain the Linux-only
fallback if the subprocess turns out to be a problem. Cameras are found by USB port on Linux
(`/dev/v4l/by-path/*usb*-video-index0`: the owner's three cameras share one serial number, so
`by-id` can't tell them apart), by name and index on Windows (identical names are told apart with
`-video_device_number`), by index on macOS.

Camera settings (Linux, through the V4L2 control ioctls on the device node, which work while ffmpeg
streams): after the automatics settle for three seconds, exposure and white balance are fixed at
the values they chose, the frame rate is kept (no longer exposures in the dark) and the power-line
filter set to 50 Hz; the automatics are restored on exit, so Board Manager finds the cameras as it
left them (`vision.LockSettings`). ffmpeg can't set these through DirectShow or AVFoundation, so on
Windows and macOS the cameras keep their automatics for now. The cameras must not adjust on their own: a light changing in the room
must show as a changed frame, which the tracker can then decide about, not as a slow drift the
camera hides and the reference frame no longer matches.

**Sync.** Each camera has a goroutine that keeps only its newest decoded frame. A shot is the newest
frame of every camera at a tick (15 per second while idle). Skew between cameras is at most one
frame period (33 ms at 30 fps); the tracker only scores a dart after several identical shots, so
skew cannot split a dart across shots.

**MJPEG decode** is the main cost: every frame must be decoded to see if anything changed. ffmpeg
does it (above), at the camera's 30 fps, and drops frames to the shot rate (15 per second) after
decoding. To be measured on the Pi; the levers are the 800×600 mode and fewer shots per second.

## Calibration

Each camera's calibration is a homography from the board plane (board units, y up, r = 1 at the
outer double wire) to its image. A homography is exact for a plane seen through a lens without
distortion; the dart's tip lies on the board plane, so mapping the tip's pixel back gives its board
position.

1. **Points.** The player clicks the four points where the outer double wire meets the wires at
   20|1, 6|10, 3|19 and 11|14, about 90° apart, then the bull's centre (`vision.CalibrationPoints`),
   on a still of each camera. Four points fix a homography; the fifth gives the fit an error to
   report. Optional later: more points (every wire crossing of the double ring) to average out
   click error.
2. **Solve.** `vision.FitHomography`: the normalised direct linear transform (Hartley and
   Zisserman, _Multiple View Geometry_, 2nd ed., section 4.4), pure Go, no dependency. OpenCV is not
   needed for an 8×8 linear system; a cgo OpenCV binding would break the static builds.
3. **Readout.** The reprojection error in pixels and in millimetres on the board, per camera.
   Above about 2 mm the page asks to click again.
4. **Automatic** (`vision.AutoCalibrate`, the page's Auto; the five clicks stay as the fallback).
   The player clicks once on the 20's bed of the empty board; the bridge finds the bull (edge lines
   voting), the board's view up to its rotation (ring edges along rays from the bull, the ellipses
   they lie on, and of those the one that puts every ring where the image changes most once scaled,
   since the bright rim round the numbers draws as many rays as the double ring), the rotation
   (the click, then the beds' alternating colours) and then fits the homography to about 700–900 of
   the board's own edges (`vision.Refine`). Each edge is located by fitting a step with a wire in it
   (dark, wire, light) to the brightness across it, judged on the whole profile, and the
   homography is fitted point to line (an edge says where it is across itself, not along). It
   refuses (the page keeps the old calibration and says why) when the clicked bed isn't dark,
   fewer than 600 edges are found, they miss by more than 1.25 px on average, or the click isn't
   on the 20 of what was found. Not caught: a click on another dark bed (the 12 or 18) gives a
   calibration turned two segments; the page draws the 20 where the calibration puts it.
   Measured: on the synthetic rig within 0.05–0.2 px of the true camera (poses, exposure, noise),
   1 px with slight barrel distortion (k1 −0.02). On the owner's three cameras (2026-12-09, one rig): all 66 empty frames
   calibrated, the edges fitted to 0.7–1.1 px, repeatable within 2.4 px, the double ring 6–10 px
   from where the five clicks put it; mapping the recorded darts' tips through each camera, the
   cameras' farthest-apart tip went from a median 8.3 mm (clicked) to 5.1 mm (automatic). The
   long tail (90th percentile 112 mm, either way) is detection, not calibration.
   (`TestAutoCalibrateOnRecordedFrames`, run with `VISION_DATASET` set.) The earlier finding that a
   plain edge fit pulled the double ring 4–7 px inward came from the edge search (taking a side of
   each wire, and point-to-point fitting), not from the lens: the clicks themselves sit 3–4 px off
   at the treble ring.
5. **Store** in the bridge's state dir (`vision.json`: per camera its device, mode, exposure,
   white balance and homography), written atomically like `bridge.toml`.
6. **Drift.** After each takeout the empty board is compared with the calibration's reference
   through the homography (the wires' edges should line up). When the mismatch grows past a
   threshold (a bumped camera), the board's status says so and the Boards page prompts to
   recalibrate.

Lens distortion: a one-parameter radial term (k1 round the image centre) fitted with the
homography fixed strong synthetic barrel distortion (6.3 px to 0.1 px) but made the owner's cameras
worse (edges 1.2–1.4 px instead of 0.7–1.1, tips 5.7 mm apart instead of 5.1), so it is not used; a
lens strong enough to matter is refused (the fit misses by more than 1.25 px) rather than trusted.

The prototype calibrates on its own local page (`bridge vision`, served by the bridge on the board's
machine). In the product, the calibration UI travels over the existing bridge socket: the backend asks for a still
(`vision.still`), the SPA shows it, the clicks go back as `vision.calibrate` with the points. New
messages in `schema/adbridge-v1.json`, owner-only on the backend like the live camera preview.

## Detection

Implemented in the foundation (classical, no learned model):

1. **Reference.** The empty board after a takeout, per camera. The board after the last dart is the
   next dart's "before".
2. **Motion.** The share of pixels that changed between consecutive shots. Above a small share
   something moves; above a large one (2 % here) it is a hand: `takeout.started`.
3. **Settle.** A change counts only after `SettleShots` (3) still shots: no scoring of a dart in
   flight or wobbling.
4. **Ends per camera.** Only pixels within 1.4 board radii count (a person beside the board is not
   motion). Pixels that changed between "before" and now, joined into regions (gaps up to 2 px are
   bridged, as a dart part with the bed's gray behind it leaves holes), the largest region, and the
   two ends of its main axis (principal component), each mapped through the camera's inverse
   homography onto the board.
5. **Tip by agreement.** Only the tip lies on the board plane, so only the tip maps to the same
   board point from every camera; the flight, standing out of the plane, lands somewhere different
   from each. The tip is the end the cameras agree on, and the answer the median of each camera's
   chosen end, so one camera that saw something else is outvoted. At least two cameras must see the
   dart (a one-camera rig falls back to the region's narrower end). On the owner's board stills this
   rule scored more darts right than the narrower-end guess it replaced, and more than any cut-off
   that drops a disagreeing camera (see the benchmark).
6. **Score.** `vision.SegmentAt`, ported from `backend/src/shared/board.ts` and tested against the
   fixture that file generates (`detection-lab/tests/fixtures/board.json`).
7. **Takeout finished** when a settled shot matches the empty reference again. The new empty board
   becomes the reference, so slow light changes between visits are absorbed.

Next, in the detector PR, measured on real frames:

- Only pixels inside the board's outline (r ≤ 1.2 through the homography) count, so a person
  walking past the side of the frame is not motion.
- Weighting the fusion: a camera whose region is short or wide (seen end-on, or hidden behind an
  earlier dart) counts less; disagreeing cameras lower the dart's confidence.
- Bounce-outs: a dart region that appears in flight and is gone before settling is a miss with no
  position (`bouncer`), like Board Manager's.
- Misses off the board (r > 1): scored as `M<n>`, as today.
- Darts hiding each other: the "before" is the board after the previous dart, so a new dart's
  region excludes the old ones; where it is hidden in one camera the other two still agree.
- Corrections: none from the source. The player corrects in the app; the backend already handles
  it.

**Learned model, only if needed.** If real frames show the classical tip step fails often (glare,
shadows, dart colours), a small model takes a crop around the classical estimate and predicts the
tip as a heatmap (the detection lab's architecture is our code and may be reused; its weights are
not). Inference options:

| Runtime                                            | Static build                                      | Size  | Notes                                                                                  |
| -------------------------------------------------- | ------------------------------------------------- | ----- | -------------------------------------------------------------------------------------- |
| onnxruntime-go                                     | no (cgo + a 15–20 MB shared library per platform) | large | the release workflow would need per-platform cgo builds                                |
| Pure Go ONNX runtimes                              | yes                                               | small | the ones known are unmaintained or partial; a risk to depend on                        |
| Hand-written inference for one small network in Go | yes                                               | tiny  | a few conv layers on a 96×96 crop is a few hundred lines and fast enough once per dart |

Recommendation: classical only for v1; if a model is needed, hand-written inference for one tiny
network, so the bridge stays a static binary.

## Real-data benchmark

`bridge vision bench DIR` runs the detector over a directory in the admin page's sample export
layout (`<id>/before-<cam>.jpg`, `<id>/after-<cam>.jpg`, `labels.jsonl`) and reports darts found,
segment right and tip error, per label tier, day and game.

**Provenance.** The only real images used are the owner's own board images: collected through the
existing sample collection (`dart_samples`) with his consent, from his own board, in his own games,
corrected and verified by him. They were read from production read-only into a temporary directory,
used, and deleted; none are in the repository, and no other user's images were read. Two tiers:

- **corrected**: darts he corrected (dragged, or a segment chosen). A gold label, but very few.
- **confirmed**: darts he left as scored in his games. Their position is the Autodarts answer he
  accepted, so this tier measures agreement with that, not truth: a weaker label.

**What it tests.** These stills are Board Manager's top-down warps of each camera, so every camera's
homography is the same fixed map (`vision.WarpedStill`). It tests the tip finding and the fusion on
real photographs of one board; not our capture, not our calibration, and nothing about other boards,
cameras or lighting.

Results (2026-12-09, one owner's board, about 450 darts over three days and six games):

| Detector                                         | Found  | Segment right | Tip error median / p90 |
| ------------------------------------------------ | ------ | ------------- | ---------------------- |
| narrower end per camera, median (the foundation) | 97.8 % | 69.3 %        | 3.3 / 34.9 mm          |
| end the cameras agree on, median (now)           | 99.8 % | 72.7 %        | 3.2 / 24.6 mm          |
| the same, dropping cameras more than 25 mm off   | 69.3 % | 59.3 %        | 1.9 / 8.4 mm           |

Per day the "now" row ranged from 67 % to 76 % segments right. The change threshold matters: 15 is
within noise of the default 25, while 40 collapses to 32 %, because the thin steel point vanishes.
The rule and its settings were chosen on these same darts, so the numbers are optimistic. The three
corrected darts are too few to say anything. Read as: on real photographs, the classical pipeline
finds nearly every dart and puts the tip within a few millimetres most of the time, but a quarter of
segments are wrong; a model, better views (raw frames, our own exposure) or both are needed for
play.

## Recording a dataset

The new model must learn from our own frames, so the prototype records them. `bridge vision
--record DIR` keeps every settled change of the board in a dataset: each dart the detector scored
and each change it could not score (a dart it missed, a shadow), since the missed ones teach a
model the most. Without `--record` the same records are kept in memory for the page only.

```
DIR/dataset.json           provenance: captured directly from the cameras, no Board Manager
DIR/<id>/before-<cam>.png  each camera before the change, lossless gray, full frame
DIR/<id>/after-<cam>.png   and after it
DIR/<id>/record.json       time, place in the visit, each camera's homography then, the
                           detector's answer (or none), the label
```

**Labels** are a person's. The easiest is the **board view**: each camera's frames warped top-down
onto the board through its homography and laid over each other, with what changed in each camera
painted in its own colour (`vision.BoardView`). Only the tip lies on the board plane, so only there
do the cameras' changes meet: the tip shows white where red, green and blue add up, while the
barrels and flights fan out in one colour each. One click there is the tip (`board`, in board
units). Other labels: the tip clicked on one or more cameras' frames (`clicks`, pixels per camera,
the most precise; the board position is their mean through the record's own homographies, so
recalibrating later in a session doesn't move earlier labels, and better calibration later can
recompute them), a typed `segment` (T20, S5, 25, Bull) when only the bed is known, `miss` (off the
board or bounced out) or `nodart` (a hand, a shadow). Label live on the vision page (its board view
shows the record being labelled, the newest records' frames are kept in memory so it works
without `--record` too) or later at a desk with `bridge vision label DIR`: the board view first,
each camera below it, a 4× loupe, keys for a segment, miss, no dart, clear, before/after and the
next unlabelled record. `bridge vision bench DIR` scores the detector against the clicked tips and
typed segments.

**Privacy.** The frames are each camera's whole view, so the room around the board is in them.
That is what a model on raw frames needs, and it is fine on the owner's own machine; before a
dataset is shared or uploaded it is cropped to the board (the consent design above). Volunteers'
recordings wait for that step.

Not recorded yet: the frames between "before" and "after" (the dart in flight). Continuous video
is about 36 GB an hour for three 720p MJPEG cameras; short clips around each dart can follow if a
model needs motion.

## Performance budget

Target on a Pi 4 or 5 with 3 cameras: a dart scored within 1 s of landing, the bridge under one
core while idle.

- Settle: 3 shots at 15 shots per second, 200 ms.
- Decode: 3 frames per shot. To be measured on the Pi (capture PR). If one 720p frame takes 15 ms
  on a Pi 5 core, 15 shots per second cost about 0.7 cores; the 800×600 mode or 10 shots per second
  bring that down.
- Change detection per shot: a pass over the pixels, small next to decoding.
- `Locate` once per dart: measured below on synthetic frames.

Measured on synthetic frames on the development desktop (x86-64), `TestLocateOnSyntheticDarts`, three
cameras, zero to two darts already in the board, sensor noise σ = 2:

| Frames   | Darts | Segment right | Tip error median / p95 / max | `Locate` per dart |
| -------- | ----- | ------------- | ---------------------------- | ----------------- |
| 640×360  | 300   | 99.0 %        | 0.20 / 0.53 / 0.87 mm        | 5.9 ms            |
| 1280×720 | 60    | 98.3 %        | 0.09 / 0.17 / 0.24 mm        | 26 ms             |

Every wrong segment was within a millimetre of a wire. The test now runs 30 darts at 720p to keep CI
quick (96.7 %: one dart, on a wire). The times are from a quiet machine; a rerun while other jobs
loaded it measured 31 ms and 113 ms, so read them as a lower bound. A Pi core is roughly three to five times
slower than this desktop's (a guess, to be measured), so `Locate` at 720p would be about 0.1 s per
dart: inside the budget. **These are not real-world evidence**: the renderer is a cartoon (flat
beds, no lens distortion, no shadows, glare or blur, perfect calibration). They show the geometry,
the blob and fusion logic and the event flow work end to end, and give an upper bound to beat.

## Data and consent

No camera frame leaves the device unless its owner turned that on for that board.

- **Capture mode** (opt in per board, off by default, its own setting next to "Help improve dart
  detection"): for each settled dart the bridge keeps the before and after frames of each camera,
  **cropped to the board** (the homography's outline plus a margin) so the room is never in them.
- **No people.** Frames are discarded before anything is stored when the hand/takeout detector
  fires, and when a skin-colour check inside the crop finds a large area. The crop does most of the
  work: a person in front of the board during a settled dart is rare.
- **Labels**: the dart as finally scored, including the player's correction. A dragged correction is
  a gold tip position; a segment-only correction is a gold segment. A labelling page (as the
  existing admin samples page, phase 2) takes tip clicks for the rest.
- **Upload** only with that consent, through the existing sample plumbing
  (`backend/src/detection/`, `dart_samples`). Those tables were built for Board Manager stills, so
  the new rows need a `source` column (`board_manager` or `bridge_vision`) and the consent's time;
  only `bridge_vision` rows and the owner's own verified board images (above) may train or
  evaluate the new pipeline.
- **Synthetic bootstrap**: `vision.SynthCamera` renders the board through any homography with darts,
  noise and gain. Next steps: dart models with varied barrels and flights, shadows, glare,
  motion blur, lens distortion and real camera poses, to tune thresholds before real frames exist.
- **Volunteers** later: the same opt-in, with a privacy text reviewed before launch.

## Testing without hardware

- `vision.Replay` reads a directory of frames (`<shot>-<camera>.png|jpg`) as shots; the camera
  source runs on it exactly as on live cameras. A capture session with the owner's rig becomes a
  folder of golden recordings with the expected events.
- Synthetic scenes as Go tests (`TestCameraSourceReplaysAVisit`: two darts, a hand, the empty board,
  written to disk and replayed).
- Live capture: `TestCameraStreamsFromFFmpeg` runs the real ffmpeg on its own test pattern
  (`lavfi`) through the same pipe, skipped where ffmpeg is missing; `TestStationScoresAndRecordsADart`
  runs the whole prototype (cameras, calibration API, tracker, page state, recording) on
  synthetic frames. Real cameras are tried by hand on the owner's Pi.

## Delivery

Each stage is one PR, reviewed before the next starts. Nothing reaches players until stage 7.

| #   | Stage                                                                                                                                                                                                                                                                                                                                                                                               | Done when                                                                  |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 1   | **Foundation** (PR 831): design, `Source` interface (Board Manager behind it, unchanged), geometry port, homography solver, synthetic renderer, classical detector and tracker on synthetic frames, directory replay                                                                                                                                                                                | tests pass; the running bridge behaves exactly as before                   |
| 2   | **Real-data benchmark** (done, `bridge vision bench`): a harness that reads the owner's verified darts (before and after stills of his own boards, read-only, outside git) and runs the classical detector on them; tip error and segment accuracy per game and day. Those stills are Board Manager's top-down warps, so they test the detector and fusion on real photographs, not our calibration | a measured accuracy on real photographs, stated as one owner's boards only |
| 3   | **Capture**: ffmpeg on every OS, locked exposure and white balance on Linux, each dart's frames recorded (prototype done: `bridge vision --record`); still to do: `--source camera` feeding the backend                                                                                                                                                                                             | a recording session on the owner's rig with Board Manager stopped          |
| 4   | **Calibration**: five clicks per camera, `vision.json`, reprojection readout (prototype done on `bridge vision`'s local page); still to do: the same in the web app over the bridge socket                                                                                                                                                                                                          | the owner's three cameras calibrated under 2 mm                            |
| 5   | **Detector on real frames**: tuned on the recordings, frame events and `source_seq`, `board.status`/`motion.state`, own stills, bounce-outs                                                                                                                                                                                                                                                         | golden recordings pass; a measured hit rate on our own labelled darts      |
| 6   | **Consent and collection**: capture mode, crop and people filter, `source` provenance in `dart_samples`, labelling page                                                                                                                                                                                                                                                                             | first own dataset                                                          |
| 7   | **Beta**: behind a flag for the owner's board, then volunteers                                                                                                                                                                                                                                                                                                                                      | played games without Board Manager                                         |

What is realistic: stages 2 to 4 are a few days each. Stage 5's accuracy is the unknown: a
classical pipeline can be playable on a well-lit board with three cameras; reaching the rate
players expect from Board Manager will likely take the dataset and possibly the small model
(stage 6 onwards).

## Risks

- **Lighting**: a ring light or room light changing mid-visit changes every pixel. Locked exposure
  makes it visible; the tracker must tell it from a hand (whole-frame vs local change) and re-take
  the reference.
- **Occlusion**: darts hiding each other in one camera; three cameras and the median help, a
  grouped visit in the treble will still be hard.
- **Reflections and shadows**: shiny barrels, a dart's own shadow on the board (shifts the
  narrow-end estimate). Diffuse lighting and the learned crop model are the mitigations.
- **Camera shake**: a dart's impact moves a loosely mounted camera, so the whole frame changes;
  detected as drift, and the settle step waits it out.
- **MJPEG decode on a Pi 4**: may force 800×600 or fewer shots per second.
- **Lens distortion**: a homography-only calibration may cost a few millimetres at the rim.
- **Licence of the owner's own images**: the terms' exclusive licence to Autodarts may cover the
  images Board Manager produced even for the board's owner. The owner decided to use his own; if
  that reading turns out to hold, the stage 2 benchmark moves to the stage 3 recordings, which are
  captured without Board Manager.
- **Board Manager on the same machine**: both cannot open the cameras. The bridge refuses the
  camera source while a Board Manager is reachable at its configured URL.

## Decisions

Agreed with the owner on 2026-12-09:

1. Cross platform from the start: Linux, Windows and macOS through ffmpeg (changed from Linux only
   on the owner's word, 2026-12-09).
2. Classical only in v1: no cgo, no ONNX runtime.
3. Capture mode opt-in per board, off by default, cropped to the board. Volunteers need a privacy
   text reviewed first.
4. Capture through an ffmpeg subprocess on every OS; camera controls through V4L2 ioctls on Linux.
5. The owner's own verified board images as the real-data benchmark (see the top).

Open: the capture session on the Pi rig with Board Manager stopped. It is scheduled when the
detector is ready for live frames, with the exact steps and duration given then.

## Sources

- R. Hartley, A. Zisserman, _Multiple View Geometry in Computer Vision_, 2nd ed., Cambridge
  University Press, 2004: the normalised DLT for homographies (section 4.4).
- W. McNally et al., "DeepDarts: Modeling Keypoints as Objects for Automatic Scorekeeping in Darts
  using a Single Camera", CVPR Workshops 2021. Read for background only. Its repository
  (github.com/wmcnally/deep-darts) has no licence, so its code, dataset and weights are not used.
- V4L2 API: the Linux kernel's Video for Linux 2 documentation (ioctls and camera controls).
- `vladimirvivien/go4vl`: MIT, but cgo; not used.
- Board geometry: our own `backend/src/shared/board.ts`; the detection lab's `lab/board.py` mirrors
  it. The lab's code is our work; its model and figures are not used.
