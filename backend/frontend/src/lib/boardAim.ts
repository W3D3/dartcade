// The correction lens: a round magnifier over the dartboard showing the spot under the pointer.
// A finger would hide that spot, so on touch the lens floats above it or beside it (lensPrefs); a mouse
// or the keyboard puts it right over the spot. Board points are in board units, r = 1 at the outer
// double wire, y up; screen points are viewport pixels.

import type { Segment } from '$lib/api/game-ws'
import { R, SEGS, segAngle, segmentAt } from '$shared/board.js'

export type Pt = { x: number; y: number }

export const LENS = {
  /** The range the wheel moves the magnification in (lensPrefs sets where it starts). */
  minZoom: 2,
  maxZoom: 5,
  /** Room between a lifted lens and the finger, and between the lens and the screen's edge. */
  gapPx: 28,
  edgePx: 8,
  /** How far an arrow key moves the spot, in board units (about a treble ring's width). */
  step: 0.03,
}
/** How long a press must last before the lens opens. */
export const LENS_HOLD_MS = 300

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** Each lens size: its share of the board's width, within these pixel bounds. */
export const LENS_SIZE = {
  small: { share: 0.28, min: 100, max: 170 },
  medium: { share: 0.36, min: 120, max: 220 },
  large: { share: 0.46, min: 150, max: 280 },
} as const
export type LensSize = keyof typeof LENS_SIZE

/** The lens's diameter for a board drawn `boardPx` wide. */
export function lensSize(boardPx: number, size: LensSize = 'medium'): number {
  const s = LENS_SIZE[size]
  return Math.round(clamp(boardPx * s.share, s.min, s.max))
}

/** Where the lens goes from the spot: right over it (a mouse, the keys), above a finger, or beside it. */
export type LensPlace = 'over' | 'above' | 'side'

/** Where the lens's centre goes for the spot at `spot`. Above a finger it flips below it when there's no
 *  room on top; beside it, it sits left and a little up and flips right by the left edge. It always stays
 *  whole inside the viewport. `flipped`: it went the other way. */
export function lensCentre(
  spot: Pt,
  size: number,
  place: LensPlace,
  viewport: { width: number; height: number },
): Pt & { flipped: boolean } {
  const r = size / 2
  const off = r + LENS.gapPx
  let at = spot
  let flipped = false
  if (place === 'above') {
    flipped = spot.y - off - r < LENS.edgePx
    at = { x: spot.x, y: flipped ? spot.y + off : spot.y - off }
  } else if (place === 'side') {
    flipped = spot.x - off - r < LENS.edgePx
    at = { x: flipped ? spot.x + off : spot.x - off, y: spot.y - r / 2 }
  }
  return {
    x: clamp(at.x, LENS.edgePx + r, viewport.width - LENS.edgePx - r),
    y: clamp(at.y, LENS.edgePx + r, viewport.height - LENS.edgePx - r),
    flipped,
  }
}

/** The lens's viewBox: `size` pixels of board around `view` (the board SVG's units, y down),
 *  `zoom` times bigger than the board draws them (`pxPerUnit`). */
export function lensViewBox(view: Pt, size: number, pxPerUnit: number, zoom: number): { x: number; y: number; w: number } {
  const w = size / (pxPerUnit * zoom)
  return { x: view.x - w / 2, y: view.y - w / 2, w }
}

/** What a dart at this board point would be, as the lens names it: "T20", "Bull", or "Miss" past the double. */
export function spotLabel(p: Pt): string {
  const s = segmentAt(p.x, p.y)
  return s.bed === 'Outside' ? 'Miss' : s.name
}

/** The middle of a segment's bed (board units): where a dart without a spot is drawn, and where a
 *  snapped dart lands. A miss sits just past the double wire at its number; null for no number. */
export function bedCentre({ bed, number }: Segment): Pt | null {
  if (number === 25) return { x: 0, y: (R.bull50 + R.bull25) / 2 }
  if (number === 50) return { x: 0, y: R.bull50 / 2 }
  const si = SEGS.indexOf(number)
  if (si < 0) return null
  const a = segAngle(si)
  const r =
    bed === 'Outside'
      ? R.db + 0.08
      : bed === 'SingleInner'
        ? (R.bull25 + R.si) / 2
        : bed === 'Triple'
          ? (R.si + R.tr) / 2
          : bed === 'Double'
            ? (R.so + R.db) / 2
            : (R.tr + R.so) / 2
  return { x: r * Math.cos(a), y: r * Math.sin(a) }
}

/** A point moved to the middle of the bed it is in (ring by radius, so an inner single stays inner): where
 *  a snapped dart lands. Past the double it goes just outside the wire, at its number. */
export function snapToBed(p: Pt): Pt {
  const r = Math.hypot(p.x, p.y)
  if (r <= R.bull50) return { x: 0, y: 0 }
  if (r <= R.bull25) return { x: 0, y: (R.bull50 + R.bull25) / 2 }
  const a = segAngle(SEGS.indexOf(segmentAt(p.x, p.y).number))
  const mid =
    r <= R.si
      ? (R.bull25 + R.si) / 2
      : r <= R.tr
        ? (R.si + R.tr) / 2
        : r <= R.so
          ? (R.tr + R.so) / 2
          : r <= R.db
            ? (R.so + R.db) / 2
            : R.db + 0.08
  return { x: mid * Math.cos(a), y: mid * Math.sin(a) }
}

const KEYS: Partial<Record<string, Pt>> = {
  ArrowUp: { x: 0, y: 1 },
  ArrowDown: { x: 0, y: -1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
}

/** The spot moved one step by an arrow key (null for any other key), kept on the board's round background. */
export function nudge(at: Pt, key: string): Pt | null {
  const d = KEYS[key]
  if (!d) return null
  return clampToView({ x: at.x + d.x * LENS.step, y: at.y + d.y * LENS.step }, 1).at
}

/** The magnification after a wheel turn: up zooms in. */
export function zoomBy(zoom: number, deltaY: number): number {
  return clamp(zoom * Math.exp(-deltaY * 0.002), LENS.minZoom, LENS.maxZoom)
}

/** Keeps a board point inside the visible, round board area (the view is clipped to it, and a
 *  magnified one shows less of it), so a dart dropped past the edge stays on screen. `outside`: the
 *  point was past that area and `at` is on its edge. Board units, y up. */
export function clampToView(p: Pt, zoom: number): { at: Pt; outside: boolean } {
  const lim = 1.06 / zoom
  const r = Math.hypot(p.x, p.y)
  return r <= lim ? { at: p, outside: false } : { at: { x: (p.x * lim) / r, y: (p.y * lim) / r }, outside: true }
}
