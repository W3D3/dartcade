// How the match screen plays a kept stroke, and how long that takes: shared, so the bot scheduler
// waits for a roll to finish before the next dart (a new try ends the roll on every screen).
import type { PathPt } from './types.js'

/** A pause before a stroke rolls, for the suspense (and to look up from the board). */
export const ROLL_DELAY_MS = 3000

/** The camera's zoom onto the ball before it rolls. */
export const ZOOM_MS = 450

/** How long the camera circles a played-out hole. */
export const ORBIT_MS = 4500

/** Real balls roll too fast to follow on a zoomed-in screen. */
export const PLAYBACK = 0.6
/** Within this far of the cup (mm) a roll slows down, reaching SLOW_MO at half the distance. */
const SLOW_MO_RANGE = 300
export const SLOW_MO = 0.25

/** Path samples per second of a roll at full speed (the physics samples at 60 Hz). */
const SAMPLES_PER_S = 60

/** Playback speed at a frame of a roll: a bit slower than real time to follow it, and slow motion
 *  near the cup, where it gets exciting. */
export function rollRate(at: PathPt, cup: readonly number[]): number {
  const d = Math.hypot(at[0] - (cup[0] ?? 0), at[1] - (cup[1] ?? 0))
  // Eases from PLAYBACK at SLOW_MO_RANGE down to SLOW_MO at half of it, so it never lurches
  const t = Math.min(1, Math.max(0, (SLOW_MO_RANGE - d) / (SLOW_MO_RANGE / 2)))
  return PLAYBACK + (SLOW_MO - PLAYBACK) * t * t * (3 - 2 * t)
}

/**
 * How long a kept stroke takes on screen, from the moment it is kept until the balls rest: the
 * pause, the zoom, and every path sample at its playback rate (with slow motion, the longest a
 * viewer can have it). The orbit of a played-out hole isn't counted: the game then waits on the
 * scorecard anyway.
 */
export function rollMs(own: readonly PathPt[], others: readonly (readonly PathPt[])[], cup: readonly number[]): number {
  const frames = Math.max(own.length, ...others.map(p => p.length))
  let ms = ROLL_DELAY_MS + ZOOM_MS
  for (let i = 0; i < frames - 1; i++) ms += 1000 / (SAMPLES_PER_S * rollRate(own[Math.min(i, own.length - 1)], cup))
  return Math.ceil(ms)
}
