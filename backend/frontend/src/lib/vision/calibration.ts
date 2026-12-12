// A camera board's calibration (Boards-Calibration, Boards-Calibrate boards): the words and geometry the
// Calibration tab and the Calibrate page need from the bridge's VisionState and the board's camera health.
import type { Board, VisionCamera } from '$lib/api'
import type { CameraVerdict } from '$shared/cameraHealth.js'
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

/** A camera's line in the Calibrate page's strip, while camera `cams[step]` is being calibrated. */
export function stripState(
  cam: number,
  run: { cams: number[]; step: number; fitted: boolean; calibrated: boolean },
): { text: string; done: boolean } {
  const at = run.cams.indexOf(cam)
  if (at === run.step) return { text: 'Click the 20', done: false }
  // A camera outside this run keeps whatever calibration it had
  const done = run.fitted || (at === -1 ? run.calibrated : at < run.step)
  if (done) return { text: 'Calibrated', done: true }
  return { text: at === -1 ? 'Not calibrated' : 'Next', done: false }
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
