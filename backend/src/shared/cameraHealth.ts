/** What counts as a camera in trouble on the camera source, and how the board's pages say it. The bridge only measures. */

export const CAMERA_HEALTH = {
  /** No new frame for this long: the camera stopped. */
  stalledMs: 3000,
  /** Frames arriving later than this: it runs behind (the tracker waits up to a second for a late camera). */
  behindMs: 300,
  /** Missing this many of the last 20 scored darts: it runs behind, or something blocks its view. */
  behindUnseen: 3,
  /** The board this far from the calibration, at most: darts near a wire score in the wrong bed. */
  movedMm: 1.5,
} as const

/** Worst first: a camera shows its worst problem. */
export const CAMERA_VERDICTS = ['stopped', 'moved', 'behind', 'ok'] as const
export type CameraVerdict = (typeof CAMERA_VERDICTS)[number]

export interface CameraReading {
  frameAgeMs: number
  delayMs: number | null
  unseen: number
  stopped: boolean
  drift: { mm: number | null; error: string | null } | null
}

export function cameraVerdict(c: CameraReading): CameraVerdict {
  if (c.stopped || c.frameAgeMs > CAMERA_HEALTH.stalledMs) return 'stopped'
  // Edges that can't be fitted are a camera turned off the board as often as the light being off; both stop darts scoring
  if (c.drift && (c.drift.error !== null || (c.drift.mm ?? 0) > CAMERA_HEALTH.movedMm)) return 'moved'
  if ((c.delayMs ?? 0) > CAMERA_HEALTH.behindMs || c.unseen >= CAMERA_HEALTH.behindUnseen) return 'behind'
  return 'ok'
}

const PROBLEM: Record<Exclude<CameraVerdict, 'ok'>, [one: string, many: string]> = {
  stopped: ['is not responding', 'are not responding'],
  moved: ['may have moved: recalibrate it', 'may have moved: recalibrate them'],
  behind: ['is running behind', 'are running behind'],
}

/** The worst verdict among the cameras: what the board's pages show. */
export function worstVerdict(cameras: readonly { verdict: CameraVerdict }[]): CameraVerdict {
  return CAMERA_VERDICTS.find(v => cameras.some(c => c.verdict === v)) ?? 'ok'
}

/** The cameras' state in one line, about the worst problem: "Cameras OK", "Camera 2 is not responding", "Cameras 1 and 3 may have moved: recalibrate them". Cameras are counted from 1. */
export function healthLine(cameras: readonly { index: number; verdict: CameraVerdict }[]): string {
  const worst = worstVerdict(cameras)
  if (worst === 'ok') return 'Cameras OK'
  const names = cameras.filter(c => c.verdict === worst).map(c => String(c.index + 1))
  const [one, many] = PROBLEM[worst]
  if (names.length === 1) return `Camera ${names[0]} ${one}`
  return `Cameras ${names.slice(0, -1).join(', ')} and ${names.at(-1)} ${many}`
}
