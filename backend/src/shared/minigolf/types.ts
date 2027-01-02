// Minigolf's data: holes in course space (millimetres, x right, y down) and shots.
// Design: docs/superpowers/specs/2026-10-09-minigolf-core-bench-design.md

export type Pt = readonly [number, number]
/** A point on a shot's path: x, y and, in 3D, the ball centre's height, mm. */
export type PathPt = readonly [number, number, number?]

/** A rail: a polyline, or a closed polygon when `closed` (an obstacle block). */
export interface Wall {
  points: Pt[]
  closed?: boolean
  /** Bounce, 0..1; Physics.wallRestitution when absent. */
  restitution?: number
  /** mm; Physics.wallThickness when absent. */
  thickness?: number
}

/** A round obstacle the ball bounces off. `kick` (mm/s) is added along the normal on each hit. */
export interface Bumper {
  at: Pt
  r: number
  restitution?: number
  kick?: number
}

/** Ground that isn't flat, pushing the ball with `strength` (mm/s²) while it's on it. A radial
 *  slope is a round hill (strength > 0 pushes away from its centre) or bowl (< 0 pulls in) out to
 *  `radius`; a bump is a ridge from `from` to `to`, falling away on both sides out to `width`. */
export type Slope =
  | { radial: { center: Pt; radius: number; strength: number } }
  | { bump: { from: Pt; to: Pt; width: number; strength: number } }

/** Ground shaped by height: a mesa is a raised rectangle from `from` to `to`, falling to the felt
 *  over each side's own width (left, top, right, bottom): a wide side is a ramp, a narrow one a
 *  cliff. */
export type Terrain = { mesa: { from: Pt; to: Pt; height: number; edges: [number, number, number, number] } }

/** A raised track the ball rolls over, from `from` to `to`, `width` wide: a ramp `ramp` mm long
 *  rises from the felt at each end to a flat deck `height` mm above the flat felt, high enough for
 *  a ball to roll underneath. With `rails`, rails along both sides keep the ball on it; without,
 *  it can fall off. */
export interface Bridge {
  from: Pt
  to: Pt
  width: number
  height: number
  ramp: number
  rails: boolean
}

/** A loop-the-loop whose foot is at `at`, the ball running in along `dir`: the track rises off the
 *  felt round a vertical circle of `radius` mm and comes down one lane to the right, carrying on
 *  the way it went in. Too slow, the ball falls off the top or rolls back out. */
export interface Loop {
  at: Pt
  dir: Pt
  radius: number
  /** How wide the way in is, mm: guide rails funnel the ball from this width down to the track. `LOOP_MOUTH` when absent. */
  width?: number
}

/** A strip of different felt from `from` to `to`, `width` wide: a speed pad (`boost`) pushes the
 *  ball along it, from `from` towards `to`; `sand` slows it hard, `ice` hardly at all. */
export interface Zone {
  from: Pt
  to: Pt
  width: number
  surface: 'boost' | 'sand' | 'ice'
}

/** A tunnel: a ball rolling onto its mouth at `from` comes out at `to`, as fast and heading the
 *  same way as it went in. */
export interface Tunnel {
  from: Pt
  to: Pt
}

/** A course piece built on top of the ground ($shared/minigolf/3d/items.ts). */
export type Item = { bridge: Bridge } | { loop: Loop } | { zone: Zone } | { tunnel: Tunnel }

/** A curved outline edge's two control points (a cubic Bézier alongside its corners). */
export type Curve = { c1: Pt; c2: Pt }

/** A circle baked into the outline (e.g. the round green round a cup). */
export interface Circle {
  center: Pt
  r: number
}

/** The outline's editable source: corners, an optional curve per edge, and circles unioned in.
 *  `curves[i]` curves the edge from `corners[i]` to `corners[i + 1]` (wrapping); `null` is straight. */
export interface Shape {
  corners: Pt[]
  curves: (Curve | null)[]
  circles: Circle[]
}

export interface Hole {
  id: string
  name: string
  par: number
  /** The felt's edge; rails run along it. */
  outline: Pt[]
  /** The outline's editable source, when it was drawn with the shape tools; baked into `outline`. */
  shape?: Shape
  walls: Wall[]
  bumpers: Bumper[]
  slopes: Slope[]
  terrain?: Terrain[]
  items?: Item[]
  tee: Pt
  cup: { at: Pt; r: number }
}

export interface Course {
  id: string
  name: string
  holes: Hole[]
}

/** A putt: a unit direction in course space and power 0..1. */
export interface Shot {
  dir: Pt
  power: number
}

/** Another player's ball on the hole, in the way of a putt (ball contact). */
export interface OtherBall {
  id: number
  at: PathPt
}

/** Another player's ball a putt moved: its path (same timeline as the putt's), where it stopped. */
export interface MovedBall {
  id: number
  path: PathPt[]
  rest: PathPt
  holed: boolean
}

/** `path` is the ball sampled at 60 Hz for animation, starting at the ball and ending at `rest`.
 *  On a hole with items `rest` carries the ball centre's height, so a ball on a bridge stays on it.
 *  `others`: the balls it knocked, when other balls were on the hole. */
export interface ShotResult {
  path: PathPt[]
  rest: PathPt
  holed: boolean
  others?: MovedBall[]
  /** When the ball knocked into a rail, wall, bumper or ball, in (fractional) path samples. */
  hits: number[]
}

/** A golf ball, 42.7 mm across. */
export const BALL_R = 21.35
