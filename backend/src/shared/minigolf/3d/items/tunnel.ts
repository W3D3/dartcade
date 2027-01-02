// A tunnel: a round mouth on the felt and an exit elsewhere. A ball rolling onto the mouth (its
// centre within the mouth, on the felt) comes out at the exit as fast and heading the same way.
import { BALL_R, type Hole, type Pt, type Tunnel } from '../../types.js'
import { heightAt } from '../ground.js'
import type { ItemShape } from '../items.js'

/** The mouth's and the exit's radius, mm: wider than the ball, as a cup is. */
export const TUNNEL_R = 70

/** A round part seen from above: 16 corners round c, arithmetic only (the rational circle). */
export function disc(c: Pt, r: number): Pt[] {
  return Array.from({ length: 16 }, (_, k): Pt => {
    // t runs over [-1, 1) twice: a half circle each, the second turned over
    const t = ((k % 8) - 4) / 4
    const [cos, sin] = [(1 - t * t) / (1 + t * t), (2 * t) / (1 + t * t)]
    const side = k < 8 ? 1 : -1
    return [c[0] + side * cos * r, c[1] + side * sin * r]
  })
}

export function tunnelShape(hole: Hole, t: Tunnel): ItemShape {
  return {
    top: () => null,
    build: () => {},
    rails: [],
    footprint: [disc(t.from, TUNNEL_R), disc(t.to, TUNNEL_R)],
    feel: () => null,
    warp: (p, z) => {
      const [dx, dy] = [p[0] - t.from[0], p[1] - t.from[1]]
      const onFelt = z - BALL_R - heightAt(hole, p) < 2
      return onFelt && dx * dx + dy * dy < (TUNNEL_R - BALL_R) * (TUNNEL_R - BALL_R) ? t.to : null
    },
  }
}
