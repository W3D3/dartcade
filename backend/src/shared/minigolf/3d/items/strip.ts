// A straight strip from `from` to `to`, `width` wide (a bridge's deck, a zone): its axis, its
// corners seen from above and where a point lies along it.
import type { Pt } from '../../types.js'

export type Strip = { from: Pt; to: Pt; width: number }

/** The strip's length and its unit direction. */
export function axis(st: Strip) {
  const dx = st.to[0] - st.from[0]
  const dy = st.to[1] - st.from[1]
  const len = Math.sqrt(dx * dx + dy * dy)
  return { len, ux: dx / len, uy: dy / len }
}

/** A strip with no length (refused by validateHole, still drawn while it's being dragged) along x. */
export const len0 = (a: ReturnType<typeof axis>) => (a.len === 0 ? { len: 0, ux: 1, uy: 0 } : a)

/** The strip seen from above: its four corners. */
export function stripCorners(st: Strip): Pt[] {
  const { ux, uy } = len0(axis(st))
  const [ax, ay] = [uy * (st.width / 2), -ux * (st.width / 2)]
  return [
    [st.from[0] + ax, st.from[1] + ay],
    [st.to[0] + ax, st.to[1] + ay],
    [st.to[0] - ax, st.to[1] - ay],
    [st.from[0] - ax, st.from[1] - ay],
  ]
}

/** How far along the strip p is, mm from `from`, or null when p isn't over it. */
export function alongStrip(st: Strip, p: Pt): number | null {
  const { len, ux, uy } = axis(st)
  if (len === 0) return null
  const [px, py] = [p[0] - st.from[0], p[1] - st.from[1]]
  const s = px * ux + py * uy
  const d = px * uy - py * ux
  return s < 0 || s > len || Math.abs(d) > st.width / 2 ? null : s
}
