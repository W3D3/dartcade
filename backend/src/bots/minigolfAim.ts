// A Minigolf bot's putt: along the shortest way to the cup the hole allows. With a clear line it putts
// at the cup, hard enough to drop it; around a bend at the point it can see that is nearest the cup
// along the felt (the corner), hard enough to roll just past it. The dart for that putt is the point
// shotFromDart (shared/minigolf/shot.ts) reads back: the angle is the direction, the distance the power.
import type { Point } from '../session/types.js'
import { R } from '../shared/board.js'
import { distanceField } from '../shared/minigolf/bot.js'
import { bounds, lineClear } from '../shared/minigolf/geometry.js'
import type { Physics } from '../shared/minigolf/physics.js'
import { BALL_R, type Hole, type Pt } from '../shared/minigolf/types.js'

const RAYS = 120
const STEP = 25
// The felt distance's grid: coarse enough to build quickly once per hole, fine enough to find a corner
const CELL = 100
// How far past its target a putt rolls: through the cup (as the preview seed's putts), just past a corner
const CUP_ROLL = 1.2
const CORNER_ROLL = 1.1

const fields = new WeakMap<Hole, (p: Pt) => number>()

/** The distance from `p` to the cup along the felt (around rails, walls and bumpers), Infinity off it. */
export function feltDistance(hole: Hole, p: Pt): number {
  let field = fields.get(hole)
  if (!field) {
    field = distanceField(hole, CELL)
    fields.set(hole, field)
  }
  return field(p)
}

// The ball rolls from a to b without touching anything: its middle and both its sides
function clearFor(hole: Hole, a: Pt, b: Pt): boolean {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (len === 0) return true
  const [nx, ny] = [(-(b[1] - a[1]) / len) * BALL_R, ((b[0] - a[0]) / len) * BALL_R]
  return [0, 1, -1].every(k => lineClear(hole, [a[0] + k * nx, a[1] + k * ny], [b[0] + k * nx, b[1] + k * ny]))
}

/** Where the putt from `ball` goes: the cup when the ball can roll straight in, else the point it can
 *  roll to in a straight line that is nearest the cup along the felt. */
export function puttTarget(hole: Hole, ball: Pt): { to: Pt; cup: boolean } {
  const cup = hole.cup.at
  if (clearFor(hole, ball, cup)) return { to: cup, cup: true }
  const { minX, minY, maxX, maxY } = bounds(hole.outline)
  const far = Math.hypot(maxX - minX, maxY - minY)
  let to = cup
  let best = Infinity
  for (let k = 0; k < RAYS; k++) {
    const [dx, dy] = [Math.cos((2 * Math.PI * k) / RAYS), Math.sin((2 * Math.PI * k) / RAYS)]
    const at = (d: number): Pt => [ball[0] + dx * d, ball[1] + dy * d]
    // How far the ball rolls clear along the ray: a clear line is clear to every nearer point too
    let [lo, hi] = [0, far]
    while (hi - lo > STEP) {
      const mid = (lo + hi) / 2
      if (clearFor(hole, ball, at(mid))) lo = mid
      else hi = mid
    }
    // The way to the cup has no low point inside what the ball can see, so the best point is at the
    // end of a ray: there, a ball's width short of whatever stops it
    const end = at(Math.max(0, lo - 2 * BALL_R))
    const v = feltDistance(hole, end)
    if (v < best) [to, best] = [end, v]
  }
  return { to, cup: false }
}

/** What a try of this visit did: its strength and where the ball stopped. */
export type LastTry = { power: number; rest: Pt }

/**
 * The board point (r = 1 at the double wire, y up) whose dart putts from `ball` along the shortest way.
 * After a try that fell short (uphill) or rolled too far (downhill), the strength is corrected from
 * how far that try got, as a player would on the next try.
 */
export function minigolfAim(hole: Hole, physics: Physics, ball: Pt, last: LastTry | null = null): Point {
  const { to, cup } = puttTarget(hole, ball)
  const [dx, dy] = [to[0] - ball[0], to[1] - ball[1]]
  const len = Math.hypot(dx, dy) || 1
  const want = (cup ? CUP_ROLL : CORNER_ROLL) * len
  const got = last && Math.hypot(last.rest[0] - ball[0], last.rest[1] - ball[1])
  const flat = want / physics.maxRoll
  const scaled = last && got ? last.power * Math.min(2, Math.max(0.5, want / got)) : flat
  const power = Math.min(1, Math.max(physics.minPutt, scaled))
  // powerAt's inverse. Inside the 25 ring every dart putts straight at the cup, so a short putt
  // elsewhere keeps its distance outside it to keep its direction
  const r = ((power - physics.minPutt) / (1 - physics.minPutt)) ** (1 / physics.powerExponent)
  const kept = cup ? r : Math.max(r, R.bull25 * 1.2)
  // Board y points up, course y down
  return { x: (kept * dx) / len, y: (-kept * dy) / len }
}
