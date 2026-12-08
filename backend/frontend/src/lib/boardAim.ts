// The correction lens: a round magnifier over the dartboard showing the spot under the pointer.
// A finger would hide that spot, so on touch the lens floats above it (below near the top of the
// screen); a mouse or the keyboard puts it right over the spot. Board points are in board units,
// r = 1 at the outer double wire, y up; screen points are viewport pixels.

import { segmentAt } from '$shared/board.js'

export type Pt = { x: number; y: number }

export const LENS = {
  /** Magnification by default, and the range the wheel moves it in. */
  zoom: 3,
  minZoom: 2,
  maxZoom: 5,
  /** The lens is this share of the board's width, within these pixel bounds. */
  share: 0.36,
  minPx: 120,
  maxPx: 220,
  /** Room between a lifted lens and the finger, and between the lens and the screen's edge. */
  gapPx: 28,
  edgePx: 8,
  /** How far an arrow key moves the spot, in board units (about a treble ring's width). */
  step: 0.03,
}
/** How long a press must last before the lens opens. */
export const LENS_HOLD_MS = 300

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** The lens's diameter for a board drawn `boardPx` wide. */
export function lensSize(boardPx: number): number {
  return Math.round(clamp(boardPx * LENS.share, LENS.minPx, LENS.maxPx))
}

/** Where the lens's centre goes for the spot at `spot`: `lift` (a touch) puts it above the finger,
 *  or below it when there's no room above; it always stays whole inside the viewport. */
export function lensCentre(spot: Pt, size: number, lift: boolean, viewport: { width: number; height: number }): Pt & { below: boolean } {
  const r = size / 2
  const above = spot.y - r - LENS.gapPx
  const below = lift && above - r < LENS.edgePx
  const y = !lift ? spot.y : below ? spot.y + r + LENS.gapPx : above
  return {
    x: clamp(spot.x, LENS.edgePx + r, viewport.width - LENS.edgePx - r),
    y: clamp(y, LENS.edgePx + r, viewport.height - LENS.edgePx - r),
    below,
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
