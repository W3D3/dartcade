# Calibration flow UX

The Calibrate page (PR 856) sits inline under the board header and tabs, so on a laptop and a phone you
scroll to each camera's picture, then scroll again to Save. Calibrating three cameras means three scroll
trips. This reworks the flow so every step fits one viewport and runs all cameras back to back.

## What changes for the player

- **Calibrate is a full-window view.** Opening it (Calibrate all cameras, a camera's Recalibrate, or the
  Dart source card) covers the page with a bits-ui Dialog (focus kept inside, Escape leaves). Its grid is
  `100dvh`: the picture takes what the header and the action bar leave, so the frame, the instruction and
  the primary button are always on screen. Desktop keeps the artboard's layout (strip of cameras on the
  left, the picture on the right); a phone gets a compact top bar with the stepper and a bottom bar.
- **Calibrate all cameras** replaces Recalibrate all on the Calibration tab (primary button). It runs
  camera 1, 2, 3 in turn. The artboard's strip of cameras is the stepper: each entry shows the camera,
  its state (Next, Click the 20, Finding the wires, Good, OK, Redo, Failed) and is a button that jumps back
  to that camera. On a phone the strip is a row of chips `1 2 3 Check`.
- **One tap per camera, then auto-advance.** A tap calibrates at once (the bridge fits from it). When the
  fit is good the flow moves on to the next camera after 1.5 s (a countdown on the Next button; any tap
  on the picture or a button cancels it). An OK or Redo fit stays put: the words say why and Next is
  still there.
- **Precise tapping.** While a finger or the mouse is down on the picture a loupe shows the spot at 3x
  with a crosshair, above the finger so it isn't hidden; lifting places the point. The placed point stays
  drawn as a marker. Tap again anywhere to move it (calibrates again). Undo goes back to the previous
  point of this camera (calibrates there again; the bridge keeps only the latest fit, so Undo is a
  re-click, not a restore). Keyboard: the picture is a focusable control, arrows move the marker (Shift:
  10x), Enter calibrates there.
- **Where is the 20.** A small dartboard drawing beside the instruction with the single 20 bed lit.
- **Quality in words.** From `errorMm`: good up to 0.75 mm, OK up to `CAMERA_HEALTH.movedMm` (1.5 mm,
  the point where darts near a wire score in the wrong bed), above that Redo. Shown per camera in the
  strip and the check step, with the number in mm.
- **One check step at the end** (runs of more than one camera): the cameras side by side with their
  wires and quality, Fit board (optional: measures the board's rings across every camera and refits each;
  needs the board empty, up to a minute; the cameras' quality updates from its answer), and Done.
  A single camera's Recalibrate keeps Save · done, with no check step.
- **Failures stay inline.** A 422 or an unreachable board shows under the picture with Try again (the
  same point again). It changes only that camera; every other camera's fit is kept, and the strip marks
  the failed one.
- **Leaving** by Back, Escape, Done, another board or another tab sends `vision/done` exactly once (the
  existing guard).

## Shape

`lib/vision/calibration.ts` gets the run as plain data with pure transitions, so the component only
renders and sends:

```ts
type CamRun = { points: Point[]; fit: VisionCamera | null; busy: boolean; error: string | null }
type Run = { cams: number[]; at: number | 'check'; byCam: Record<number, CamRun> }
startRun(cams), placed(run, cam, point), fitted(run, cam, camera), failed(run, cam, error),
undone(run, cam) -> { run, point }, jumped(run, at), advanceAfterFit(run, cam) -> at | null,
fitQuality(errorMm) -> 'good' | 'ok' | 'redo', stepLabel(run, cam)
```

The loupe is `CameraFrame`'s, drawn as a second view of the same image (CSS background, no library: the
project has no zoom/pan dependency and this is a few lines). Everything stays behind `boards.vision.enabled`
(the Calibration tab already is). No backend or API change.

## Not done

- Pinch zoom and pan of the picture: the loupe covers the precision need with less code.
- Remembering a half-done run across a reload: leaving sends done and the bridge keeps the fits made.
