// The loop: the track leaves the felt at its foot, rides a vertical circle and comes back down one
// lane to the right, so the ball carries on beside where it went in. The track's surface never
// pushes sideways, so its guards steer the ball over: it moves right only from a quarter to three
// quarters of the turn, easing in and out, and runs straight from there, so the ball comes out
// heading the way it went in. The track is frictionless (the
// ball counts as in the air on it): it stays on over the top when v² ≥ g (radius − BALL_R) up
// there, so v² ≥ 5 g (radius − BALL_R) at the foot; slower, it falls off or rolls back out.
import { BALL_R, type Hole, type Loop, type Pt } from '../../types.js'
import { face, heightAt } from '../ground.js'
import type { ItemShape } from '../items.js'

/** The track's width, mm: two balls. */
export const LOOP_WIDTH = 100
/** How far right the track comes down from where it went up, mm: a lane and a gap wide enough
 *  that a ball falling off the top lands back on its own lane. */
export const LOOP_SHIFT = LOOP_WIDTH + 60
/** The guards along both edges stand this far in from the track, mm. */
const GUARD = 35
/** Track pieces per quarter turn. */
const QUARTER = 24

/** How far right the track is a share `t` of the way round. */
function shift(t: number): number {
  const u = Math.min(1, Math.max(0, (t - 0.25) / 0.5))
  return LOOP_SHIFT * u * u * (3 - 2 * u)
}

/** The loop's unit direction and its right (course y is down, so right of (0, -1) is (1, 0)). */
export function loopAxis(l: Loop) {
  const len = Math.sqrt(l.dir[0] * l.dir[0] + l.dir[1] * l.dir[1])
  const [ux, uy] = len === 0 ? [0, -1] : [l.dir[0] / len, l.dir[1] / len]
  return { ux, uy, rx: -uy, ry: ux }
}

/** Points round the unit circle from the foot, [cos, sin] of the turn: a quarter by the rational
 *  parametrisation (arithmetic only, the same everywhere), then turned by quarters. */
const CIRCLE: Pt[] = (() => {
  const quarter = Array.from({ length: QUARTER }, (_, k): Pt => {
    const t = k / QUARTER
    return [(1 - t * t) / (1 + t * t), (2 * t) / (1 + t * t)]
  })
  const turned = [0, 1, 2, 3].flatMap(q =>
    quarter.map(([c, s]): Pt => (q === 0 ? [c, s] : q === 1 ? [-s, c] : q === 2 ? [-c, -s] : [s, -c])),
  )
  return [...turned, [1, 0]]
})()

/** The track's middle seen from above, foot to foot: the 2D view draws it as a band. */
export function loopPlan(l: Loop): Pt[] {
  const { ux, uy, rx, ry } = loopAxis(l)
  const last = CIRCLE.length - 1
  return CIRCLE.map(([, s], k): Pt => {
    const [along, d] = [l.radius * s, shift(k / last)]
    return [l.at[0] + ux * along + rx * d, l.at[1] + uy * along + ry * d]
  })
}

/** The loop from above: a radius and half a track either side of its foot, its two lanes wide. */
export function loopFootprint(l: Loop): Pt[] {
  const { ux, uy, rx, ry } = loopAxis(l)
  const at = (s: number, d: number): Pt => [l.at[0] + ux * s + rx * d, l.at[1] + uy * s + ry * d]
  const [back, front] = [-l.radius - LOOP_WIDTH / 2, l.radius + LOOP_WIDTH / 2]
  const [left, right] = [-LOOP_WIDTH / 2, LOOP_SHIFT + LOOP_WIDTH / 2]
  return [at(back, left), at(front, left), at(front, right), at(back, right)]
}

/** Where the ball must run in from, three radii before the foot in line with it (a loop takes
 *  speed), and where it comes out to, a radius and a ball past the foot on the right lane. */
export function loopRunways(l: Loop): [Pt, Pt] {
  const { ux, uy, rx, ry } = loopAxis(l)
  const [back, out] = [3 * l.radius, l.radius + BALL_R * 2]
  return [
    [l.at[0] - ux * back, l.at[1] - uy * back],
    [l.at[0] + ux * out + rx * LOOP_SHIFT, l.at[1] + uy * out + ry * LOOP_SHIFT],
  ]
}

/** The track and its two guards as triangles; the ball rides the inside of the circle. */
export function loopShape(hole: Hole, l: Loop): ItemShape {
  const { ux, uy, rx, ry } = loopAxis(l)
  const ground = heightAt(hole, l.at)
  const r = l.radius
  return {
    feel: () => null,
    warp: () => null,
    top: () => null,
    footprint: [loopFootprint(l)],
    rails: [],
    build(pos, indices) {
      const base = pos.length / 3
      const last = CIRCLE.length - 1
      CIRCLE.forEach(([c, s], k) => {
        const along = r * s
        const up = ground + r - r * c
        // Towards the circle's middle: back along the way in by s, up by c
        const [nx, ny, nz] = [-s * ux, c, -s * uy]
        for (const side of [-1, 1]) {
          const d = shift(k / last) + (side * LOOP_WIDTH) / 2
          const [x, z] = [l.at[0] + ux * along + rx * d, l.at[1] + uy * along + ry * d]
          pos.push(x, up, z, x + nx * GUARD, up + ny * GUARD, z + nz * GUARD)
        }
      })
      // Per point: left edge, left guard top, right edge, right guard top
      const v = (k: number, side: 0 | 1, top: 0 | 1) => base + k * 4 + side * 2 + top
      for (let k = 0; k < last; k++) {
        const [c, s] = CIRCLE[k]
        const inward: [number, number, number] = [-s * ux, c, -s * uy]
        face(pos, indices, v(k, 0, 0), v(k + 1, 0, 0), v(k, 1, 0), inward)
        face(pos, indices, v(k + 1, 0, 0), v(k + 1, 1, 0), v(k, 1, 0), inward)
        for (const [side, facing] of [
          [0, [rx, 0, ry]],
          [1, [-rx, 0, -ry]],
        ] as const) {
          face(pos, indices, v(k, side, 0), v(k + 1, side, 0), v(k, side, 1), facing)
          face(pos, indices, v(k + 1, side, 0), v(k + 1, side, 1), v(k, side, 1), facing)
        }
      }
    },
  }
}
