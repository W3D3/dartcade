// A camera board's calibration (Boards-Calibration, Boards-Calibrate boards): the words and geometry the
// Calibration tab and the Calibrate page need from the bridge's VisionState and the board's camera health.
import type { Board, VisionCamera } from '$lib/api'
import { CAMERA_HEALTH, type CameraVerdict } from '$shared/cameraHealth.js'
import { dayMonth } from '$lib/fmt'

export type CameraHealth = NonNullable<Board['cameraHealth']>
export type Point = { x: number; y: number }

export const verdictOf = (health: CameraHealth | null, cam: number): CameraVerdict | null =>
  health?.cameras.find(c => c.index === cam)?.verdict ?? null

/** The cameras whose lines no longer sit on the wires, for the tab's chip and the warning. */
export const movedCameras = (health: CameraHealth | null): number[] =>
  (health?.cameras ?? []).filter(c => c.verdict === 'moved').map(c => c.index)

export type CameraLine = { text: string; ok: boolean }

/** The line under a camera's picture on the Calibration tab. */
export function cameraLine(camera: VisionCamera, verdict: CameraVerdict | null): CameraLine {
  if (!camera.calibrated) return { text: 'Not calibrated yet', ok: false }
  if (verdict === 'moved') return { text: 'Lines are off · camera may have moved', ok: false }
  if (verdict === 'stopped') return { text: 'No picture · camera not responding', ok: false }
  return { text: 'Lines on the wires', ok: true }
}

export const calibratedLine = (iso: string | null): string | null => (iso ? `Calibrated ${dayMonth(new Date(iso))}` : null)

const list = (cams: number[]): string => {
  const names = cams.map(c => String(c + 1))
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

/** The warning over the cameras when some moved since they were calibrated; null when none did. */
export function driftNotice(moved: number[], calibratedAt: string | null): { title: string; text: string } | null {
  if (!moved.length) return null
  const one = moved.length === 1
  const since = calibratedAt ? ` since ${dayMonth(new Date(calibratedAt))}` : ''
  return {
    title: one ? `Camera ${list(moved)} looks off.` : `Cameras ${list(moved)} look off.`,
    text: `${one ? 'Its' : 'Their'} lines drifted${since}, so darts near the wires on that side may be read wrong. Recalibrate ${
      one ? 'camera' : 'cameras'
    } ${list(moved)}; the others are fine.`,
  }
}

/** How well a fit sits on the wires, from its error on the board: past `CAMERA_HEALTH.movedMm` darts near a wire score in the wrong bed. */
export type FitQuality = 'good' | 'ok' | 'redo'
export const fitQuality = (errorMm: number | null): FitQuality =>
  errorMm === null || errorMm > CAMERA_HEALTH.movedMm ? 'redo' : errorMm > CAMERA_HEALTH.movedMm / 2 ? 'ok' : 'good'

/** Each quality in words: its line beside the number, one word for a phone's chip, and what to do about it. */
const QUALITY: Record<FitQuality, { line: string; short: string; advice: string }> = {
  good: { line: 'Good fit', short: 'Good', advice: 'Check the lines sit on the wires.' },
  ok: { line: 'OK fit', short: 'OK', advice: 'Tap the 20 again for a closer fit, or go on.' },
  redo: { line: 'Redo', short: 'Redo', advice: 'The lines are off. Tap the middle of the single 20 again.' },
}
export const qualityLine = (errorMm: number | null): string =>
  `${QUALITY[fitQuality(errorMm)].line}${errorMm === null ? '' : ` · ${errorMm.toFixed(1)} mm`}`
/** What to do about a fit, under its quality line. */
export const fitAdvice = (errorMm: number | null): string => QUALITY[fitQuality(errorMm)].advice

/** One camera in a calibration run: the points clicked this visit (the last one is the fit's), its fit, the request in flight. */
export type CamRun = { points: Point[]; fit: VisionCamera | null; busy: boolean; error: string | null }

/** A step of the run: the index of a camera in `cams`, or the check that ends a run of more than one camera (Fit board, Done). */
export type Step = number | 'check'

/** A calibration of `cams`, one after another. Transitions are pure; the page sends. */
export type Run = { cams: number[]; at: Step; byCam: Record<number, CamRun> }

export const startRun = (cams: number[]): Run => ({
  cams,
  at: 0,
  byCam: Object.fromEntries(cams.map(c => [c, { points: [], fit: null, busy: false, error: null }])),
})

const withCam = (run: Run, cam: number, change: Partial<CamRun>): Run => ({
  ...run,
  byCam: { ...run.byCam, [cam]: { ...run.byCam[cam], ...change } },
})

export const hasCheck = (run: Run): boolean => run.cams.length > 1
/** The camera of the current step, null on the check step. */
export const currentCam = (run: Run): number | null => (run.at === 'check' ? null : run.cams[run.at])

/** The camera's fit in this run; null for one outside it or not fitted yet. */
export const fitOf = (run: Run, cam: number): VisionCamera | null => (run.cams.includes(cam) ? run.byCam[cam].fit : null)

/** A click on the camera's picture: calibrating from it starts. Trying the last point again doesn't add it twice. */
export function placed(run: Run, cam: number, point: Point): Run {
  const points = run.byCam[cam].points
  const again = points.at(-1)?.x === point.x && points.at(-1)?.y === point.y
  return withCam(run, cam, { points: again ? points : [...points, point], busy: true, error: null })
}

/** The bridge fitted the camera. */
export const fitted = (run: Run, cam: number, fit: VisionCamera): Run => withCam(run, cam, { fit, busy: false, error: null })

/** The bridge refused or wasn't reached; the camera keeps its point (to try again) and every other camera its fit. */
export const failed = (run: Run, cam: number, error: string): Run => withCam(run, cam, { busy: false, error })

/** Back to the camera's previous point, to calibrate there again; null when there is none (the bridge keeps only its newest fit). */
export function undone(run: Run, cam: number): { run: Run; point: Point } | null {
  const points = run.byCam[cam].points
  if (points.length < 2) return null
  // Calibrating at the previous point again (`placed`) keeps it as the last one, without adding it twice
  return { run: withCam(run, cam, { points: points.slice(0, -1) }), point: points[points.length - 2] }
}

export const jumped = (run: Run, at: Step): Run => ({
  ...run,
  at: at === 'check' ? (hasCheck(run) ? 'check' : run.at) : Math.max(0, Math.min(at, run.cams.length - 1)),
})

/** Where Next goes from the current step: the next camera without a fit, else the check step; null for a run of one camera. */
export function nextStep(run: Run): Step | null {
  const at = run.at
  if (!hasCheck(run) || at === 'check') return null
  const after = run.cams.findIndex((c, i) => i > at && !run.byCam[c].fit)
  const before = run.cams.findIndex((c, i) => i < at && !run.byCam[c].fit)
  return after !== -1 ? after : before !== -1 ? before : 'check'
}

/** Where to go on by itself once `cam` fitted: only a good fit of the camera on screen moves on. */
export function autoNext(run: Run, cam: number): Step | null {
  const fit = run.byCam[cam].fit
  if (currentCam(run) !== cam || !fit || fitQuality(fit.errorMm) !== 'good') return null
  return nextStep(run)
}

/** Fit board answered: every camera of the run takes its refit. */
export const refitted = (run: Run, state: { cameras: VisionCamera[] }): Run =>
  run.cams.reduce((r, c) => (state.cameras[c] ? withCam(r, c, { fit: state.cameras[c] }) : r), run)

export type StepTone = 'current' | 'good' | 'warn' | 'idle'
/** A camera's entry in the stepper: its state in words, the same in a word for a phone's chip, and how it looks. */
export type StepState = { text: string; short: string; tone: StepTone }

/** A camera's entry in the stepper. A camera outside the run keeps the calibration it had. */
export function stepState(run: Run, cam: number, calibrated: boolean): StepState {
  if (!run.cams.includes(cam))
    return calibrated
      ? { text: 'Calibrated', short: 'Calibrated', tone: 'good' }
      : { text: 'Not calibrated', short: 'Not set', tone: 'idle' }
  const c = run.byCam[cam]
  const current = currentCam(run) === cam
  if (c.busy) return { text: 'Finding the wires', short: 'Fitting', tone: 'current' }
  if (c.error) return { text: 'Failed · try again', short: 'Failed', tone: 'warn' }
  if (c.fit) {
    const q = fitQuality(c.fit.errorMm)
    return { text: qualityLine(c.fit.errorMm), short: QUALITY[q].short, tone: current ? 'current' : q === 'redo' ? 'warn' : 'good' }
  }
  return current ? { text: 'Click the 20', short: 'Tap the 20', tone: 'current' } : { text: 'Next', short: 'Next', tone: 'idle' }
}

const ARROWS: Partial<Record<string, Point>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
}

/** Where a key moves the marker on a picture, in frame pixels: arrows by 2, with Shift by 20; null for any other key. */
export function nudged(point: Point, key: string, shift: boolean, frame: { width: number; height: number }): Point | null {
  const dir = ARROWS[key]
  if (!dir) return null
  const d = shift ? 20 : 2
  return { x: Math.max(0, Math.min(frame.width, point.x + dir.x * d)), y: Math.max(0, Math.min(frame.height, point.y + dir.y * d)) }
}

/** The camera's newest frame for an <img>; `t` keeps the browser from showing an older one. */
export const frameUrl = (boardId: string, cam: number, t: number): string =>
  `/api/boards/${encodeURIComponent(boardId)}/vision/cameras/${cam}/frame?t=${t}`

/** Where a click on a picture shown with object-fit `fit` lands in the frame's own pixels, or null outside it. */
export function toFramePoint(
  click: Point,
  box: { width: number; height: number },
  frame: { width: number; height: number },
  fit: 'cover' | 'contain',
): Point | null {
  const scale = (fit === 'cover' ? Math.max : Math.min)(box.width / frame.width, box.height / frame.height)
  const x = (click.x - (box.width - frame.width * scale) / 2) / scale
  const y = (click.y - (box.height - frame.height * scale) / 2) / scale
  return x >= 0 && y >= 0 && x <= frame.width && y <= frame.height ? { x, y } : null
}
