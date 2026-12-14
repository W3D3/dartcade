// Course pieces built on top of the ground: the height of their surface (where the ball rolls on
// them) and their solid shape as triangles, which the physics and the 3D view both use, so what is
// drawn is what the ball meets. Their rails are blocks, like the walls. Arithmetic and sqrt only,
// like geometry.ts, so every engine builds the same shapes.
import { BALL_R, type Bridge, type Hole, type Pt } from '../types.js'
import { UP, face, heightAt, type Mesh } from './ground.js'

/** A bridge's deck is this thick, mm: a ball needs the deck's height minus this to roll under it. */
export const DECK = 20
/** A bridge's rails stand this high over its deck, mm. */
export const BRIDGE_RAIL = 40
export const BRIDGE_RAIL_THICKNESS = 12
/** How finely a ramp follows its curve, mm. */
const STEP = 20

const smooth = (t: number) => t * t * (3 - 2 * t)

/** The bridge's length and its unit direction. */
function axis(b: Bridge) {
  const dx = b.to[0] - b.from[0]
  const dy = b.to[1] - b.from[1]
  const len = Math.sqrt(dx * dx + dy * dy)
  return { len, ux: dx / len, uy: dy / len }
}

/** A bridge with no length (refused by validateHole, still drawn while it's being dragged) along x. */
const len0 = (a: ReturnType<typeof axis>) => (a.len === 0 ? { len: 0, ux: 1, uy: 0 } : a)

/** The deck's top `s` mm along the bridge: a ramp eases up from the ground at each end, then flat. */
function bridgeTop(hole: Hole, b: Bridge, len: number, s: number): number {
  const r = Math.min(b.ramp, len / 2)
  if (s < r) return rampTo(heightAt(hole, b.from), b.height, s / r)
  if (s > len - r) return rampTo(heightAt(hole, b.to), b.height, (len - s) / r)
  return b.height
}
const rampTo = (ground: number, height: number, t: number) => ground + (height - ground) * smooth(t)

/** The bridge's deck seen from above: its four corners (across x when it has no length). */
export function bridgeCorners(b: Bridge): Pt[] {
  const { ux, uy } = len0(axis(b))
  const [ax, ay] = [uy * (b.width / 2), -ux * (b.width / 2)]
  return [
    [b.from[0] + ax, b.from[1] + ay],
    [b.to[0] + ax, b.to[1] + ay],
    [b.to[0] - ax, b.to[1] - ay],
    [b.from[0] - ax, b.from[1] - ay],
  ]
}

/** The deck's two ramps seen from above, from each end to where the flat deck starts. */
export function bridgeRamps(b: Bridge): [Pt[], Pt[]] {
  const { len } = axis(b)
  const t = len === 0 ? 0.5 : Math.min(b.ramp, len / 2) / len
  const [a, c, d, e] = bridgeCorners(b)
  const at = (p: Pt, q: Pt, k: number): Pt => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]
  return [
    [a, at(a, c, t), at(e, d, t), e],
    [at(a, c, 1 - t), c, d, at(e, d, 1 - t)],
  ]
}

/** Where a ball rolls on and off the bridge: a ball's width past each end. */
export function bridgeLandings(b: Bridge): [Pt, Pt] {
  const { ux, uy } = len0(axis(b))
  const d = BALL_R * 2
  return [
    [b.from[0] - ux * d, b.from[1] - uy * d],
    [b.to[0] + ux * d, b.to[1] + uy * d],
  ]
}

/** The highest ground under the bridge's flat deck, mm. */
export function groundUnderDeck(hole: Hole, b: Bridge): number {
  const { len, ux, uy } = axis(b)
  const r = Math.min(b.ramp, len / 2)
  let high = -Infinity
  for (let s = r; s <= len - r; s += STEP)
    for (const d of [-b.width / 2, 0, b.width / 2])
      high = Math.max(high, heightAt(hole, [b.from[0] + ux * s + uy * d, b.from[1] + uy * s - ux * d]))
  return high
}

/** The top of the bridge's deck over p, or null when p isn't over it. */
function topAt(hole: Hole, b: Bridge, p: Pt): number | null {
  const { len, ux, uy } = axis(b)
  if (len === 0) return null
  const [px, py] = [p[0] - b.from[0], p[1] - b.from[1]]
  const s = px * ux + py * uy
  const d = px * uy - py * ux
  return s < 0 || s > len || Math.abs(d) > b.width / 2 ? null : bridgeTop(hole, b, len, s)
}

/** What a ball whose centre is at height z rolls on at p: the highest of the ground and the items'
 *  tops below its centre (so a ball under a bridge rolls on the ground, one on it on the deck). */
export function surfaceAt(hole: Hole, p: Pt, z: number): number {
  let h = heightAt(hole, p)
  for (const { bridge } of hole.items ?? []) {
    const top = topAt(hole, bridge, p)
    if (top !== null && top <= z && top > h) h = top
  }
  return h
}

/** Where a bridge's shape changes, mm along it: every STEP along each ramp, and its two ends. */
function stations(b: Bridge, len: number): number[] {
  const r = Math.min(b.ramp, len / 2)
  const n = Math.max(1, Math.ceil(r / STEP))
  const ramp = Array.from({ length: n + 1 }, (_, k) => (r * k) / n)
  return [...ramp, ...ramp.reverse().map(s => len - s)].filter((s, k, all) => k === 0 || s > all[k - 1])
}

/** The items' solid shape, a slab per bridge (top, bottom and sides), as ground.ts's meshes are:
 *  x, y (up: the height), z (the course's y). */
export function itemMesh(hole: Hole): Mesh {
  const pos: number[] = []
  const indices: number[] = []
  for (const { bridge: b } of hole.items ?? []) {
    const { len, ux, uy } = axis(b)
    if (len === 0) continue
    const half = b.width / 2
    const base = pos.length / 3
    const ss = stations(b, len)
    for (const s of ss) {
      const top = bridgeTop(hole, b, len, s)
      const [x, y] = [b.from[0] + ux * s, b.from[1] + uy * s]
      for (const side of [-1, 1]) {
        const [vx, vy] = [x + side * uy * half, y - side * ux * half]
        pos.push(vx, top, vy, vx, top - DECK, vy)
      }
    }
    // Per station: left top, left bottom, right top, right bottom
    const v = (k: number, side: 0 | 1, bottom: 0 | 1) => base + k * 4 + side * 2 + bottom
    const across: [number, number, number] = [uy, 0, -ux]
    for (let k = 0; k + 1 < ss.length; k++) {
      face(pos, indices, v(k, 0, 0), v(k + 1, 0, 0), v(k, 1, 0), UP)
      face(pos, indices, v(k + 1, 0, 0), v(k + 1, 1, 0), v(k, 1, 0), UP)
      face(pos, indices, v(k, 0, 1), v(k + 1, 0, 1), v(k, 1, 1), [0, -1, 0])
      face(pos, indices, v(k + 1, 0, 1), v(k + 1, 1, 1), v(k, 1, 1), [0, -1, 0])
      for (const [side, out] of [
        [0, [-across[0], 0, -across[2]]],
        [1, across],
      ] as const) {
        face(pos, indices, v(k, side, 0), v(k + 1, side, 0), v(k, side, 1), out)
        face(pos, indices, v(k + 1, side, 0), v(k + 1, side, 1), v(k, side, 1), out)
      }
    }
  }
  return { positions: Float32Array.from(pos), indices: Uint32Array.from(indices) }
}

/** A rail piece standing on an item: the segment ab (mm), from height lo up to hi. */
export type ItemRail = { a: Pt; b: Pt; lo: number; hi: number }

/** The bridges' rails, one block per stretch between stations, on the deck's two edges. */
export function itemRails(hole: Hole): ItemRail[] {
  const rails: ItemRail[] = []
  for (const { bridge: b } of hole.items ?? []) {
    const { len, ux, uy } = axis(b)
    if (!b.rails || len === 0) continue
    const inset = b.width / 2 - BRIDGE_RAIL_THICKNESS / 2
    const ss = stations(b, len)
    for (let k = 0; k + 1 < ss.length; k++) {
      const [t0, t1] = [bridgeTop(hole, b, len, ss[k]), bridgeTop(hole, b, len, ss[k + 1])]
      for (const side of [-1, 1]) {
        const at = (s: number): Pt => [b.from[0] + ux * s + side * uy * inset, b.from[1] + uy * s - side * ux * inset]
        rails.push({ a: at(ss[k]), b: at(ss[k + 1]), lo: Math.min(t0, t1) - DECK, hi: Math.max(t0, t1) + BRIDGE_RAIL })
      }
    }
  }
  return rails
}
