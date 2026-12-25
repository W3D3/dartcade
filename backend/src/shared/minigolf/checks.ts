// Checks the editor shows live and Publish enforces: errors block, warnings are advice.
import { distanceToSegment, edgesOf, lineClear, pointInPolygon, segmentsIntersect } from './geometry.js'
import { validateHole } from './hole.js'
import { shapeOf } from './3d/items.js'
import { DECK, bridgeLandings, groundUnderDeck } from './3d/items/bridge.js'
import { loopRunways } from './3d/items/loop.js'
import { TUNNEL_R } from './3d/items/tunnel.js'
import { DEFAULT_PHYSICS } from './physics.js'
import { BALL_R, type Hole, type Item, type Pt, type Tunnel } from './types.js'

/** `outline` addresses a corner, `edge` the edge from that corner to the next (the editor selects it to curve it). */
export type ElementRef = {
  kind: 'outline' | 'edge' | 'tee' | 'cup' | 'bumper' | 'wall' | 'slope' | 'terrain' | 'circle' | 'item'
  index: number
}

export type Check = { level: 'error' | 'warning'; message: string; element?: ElementRef }

const itemName = (item: Item) => ('bridge' in item ? 'Bridge' : 'loop' in item ? 'Loop' : 'zone' in item ? 'Zone' : 'Tunnel')

/** How close is too close: a ball's diameter. */
const RAIL_GAP = BALL_R * 2

function elementFor(message: string): ElementRef | undefined {
  if (message.startsWith('outline')) return { kind: 'outline', index: 0 }
  if (message.startsWith('tee')) return { kind: 'tee', index: 0 }
  if (message.startsWith('cup')) return { kind: 'cup', index: 0 }
  const m = /^(\w+) (\d+)/.exec(message)
  const kind = (['wall', 'bumper', 'slope', 'terrain', 'circle', 'item'] as const).find(k => k === m?.[1])
  return m && kind ? { kind, index: Number(m[2]) - 1 } : undefined
}

/** The distance from p to the nearest edge of a polyline/polygon; Infinity for an empty one. */
function distanceToPoly(p: Pt, points: readonly Pt[], closed: boolean): number {
  const edges = edgesOf(points, closed)
  return edges.length === 0 ? Infinity : Math.min(...edges.map(([a, b]) => distanceToSegment(p, a, b)))
}

/** 32 points round c, out to [left, top, right, bottom] (an ellipse's quarters); 1 mm short,
 *  since the ground is flat again at its reach. */
function around(c: Pt, [left, top, right, bottom]: readonly number[]): Pt[] {
  return Array.from({ length: 32 }, (_, k) => {
    const [cos, sin] = [Math.cos((k / 32) * 2 * Math.PI), Math.sin((k / 32) * 2 * Math.PI)]
    return [c[0] + cos * Math.max(0, (cos < 0 ? left : right) - 1), c[1] + sin * Math.max(0, (sin < 0 ? top : bottom) - 1)]
  })
}

export function holeChecks(hole: Hole): Check[] {
  const checks: Check[] = validateHole(hole).map(message => {
    const element = elementFor(message)
    return element ? { level: 'error', message, element } : { level: 'error', message }
  })

  const distanceToOutline = (p: Pt) => distanceToPoly(p, hole.outline, true)

  if (distanceToOutline(hole.cup.at) < RAIL_GAP) {
    checks.push({ level: 'warning', message: 'Cup is close to the rail', element: { kind: 'cup', index: 0 } })
  }

  const cupNearWall = hole.walls.some(w => distanceToPoly(hole.cup.at, w.points, !!w.closed) < RAIL_GAP)
  if (cupNearWall) checks.push({ level: 'warning', message: 'Cup is close to a wall', element: { kind: 'cup', index: 0 } })

  hole.bumpers.forEach((b, i) => {
    if (distanceToOutline(b.at) - b.r < RAIL_GAP) {
      checks.push({ level: 'warning', message: 'Bumper is close to the rail', element: { kind: 'bumper', index: i } })
    }
  })

  const onAWall = hole.walls.some(w => distanceToPoly(hole.tee, w.points, !!w.closed) < BALL_R)
  if (onAWall) checks.push({ level: 'warning', message: 'Tee is on a wall', element: { kind: 'tee', index: 0 } })

  // Each shape's reach, where its ground stops: past the outline, it would lift the rail
  const reachPast = (points: Pt[]) => points.some(p => !pointInPolygon(p, hole.outline))
  hole.slopes.forEach((s, i) => {
    const w = 'radial' in s ? s.radial.radius : s.bump.width
    const centres = 'radial' in s ? [s.radial.center] : [s.bump.from, s.bump.to]
    if (reachPast(centres.flatMap(c => around(c, [w, w, w, w])))) {
      checks.push({ level: 'warning', message: 'Terrain reaches past the outline', element: { kind: 'slope', index: i } })
    }
  })

  ;(hole.terrain ?? []).forEach(({ mesa }, i) => {
    const corners: Pt[] = [mesa.from, [mesa.to[0], mesa.from[1]], mesa.to, [mesa.from[0], mesa.to[1]]]
    // A corner's ramps reach out by the edge widths (3d/ground.ts's heightAt); inward, they stay on the mesa
    if (reachPast(corners.flatMap(c => around(c, mesa.edges)))) {
      checks.push({ level: 'warning', message: 'Terrain reaches past the outline', element: { kind: 'terrain', index: i } })
    }
  })

  // A spot a ball must roll on: on the felt, clear of every wall
  const roomAt = (p: Pt) => pointInPolygon(p, hole.outline) && hole.walls.every(w => distanceToPoly(p, w.points, !!w.closed) >= BALL_R)
  const tunnels = (hole.items ?? []).flatMap(it => ('tunnel' in it ? [it.tunnel] : []))
  // An item validateHole refused may be any size: never build its shape
  const refused = (k: number) => checks.some(c => c.level === 'error' && c.element?.kind === 'item' && c.element.index === k)
  ;(hole.items ?? []).forEach((item, i) => {
    if (refused(i)) return
    const element: ElementRef = { kind: 'item', index: i }
    const warn = (message: string) => checks.push({ level: 'warning', message, element })
    const fail = (message: string) => checks.push({ level: 'error', message, element })
    const parts = shapeOf(hole, item).footprint
    const covers = (p: Pt) => parts.some(part => pointInPolygon(p, part))
    if (reachPast(parts.flat())) warn(`${itemName(item)} reaches past the outline`)
    if ('bridge' in item) {
      if (covers(hole.cup.at)) fail('Cup is under a bridge')
      if (covers(hole.tee)) warn('Tee is under a bridge')
      if (!bridgeLandings(item.bridge).every(roomAt)) warn('Bridge needs room to roll on and off at both ends')
      if (groundUnderDeck(hole, item.bridge) > item.bridge.height - DECK) warn('Ground comes up through the bridge')
    } else if ('loop' in item) {
      if (covers(hole.cup.at)) fail('Cup is under a loop')
      if (covers(hole.tee)) warn('Tee is under a loop')
      // shortcut: a wall's thickness isn't counted, only its centre line; the footprint's slack covers it
      const touches = (a: Pt, b: Pt) =>
        covers(a) || covers(b) || parts.some(part => edgesOf(part, true).some(([c, d]) => segmentsIntersect(a, b, c, d)))
      if (hole.walls.some(w => edgesOf(w.points, !!w.closed).some(([a, b]) => touches(a, b)))) fail('Loop runs into a wall')
      const [runIn, runOut] = loopRunways(item.loop)
      if (!roomAt(runIn) || !lineClear(hole, runIn, item.loop.at)) warn('Loop needs a straight run-up in front of it')
      if (!roomAt(runOut)) warn('Loop needs room to roll out')
    } else if ('tunnel' in item) {
      if (covers(hole.cup.at)) fail('Cup is on a tunnel')
      if (covers(hole.tee)) warn('Tee is on a tunnel')
      const { to } = item.tunnel
      const mouth = (t: Tunnel) => (to[0] - t.from[0]) ** 2 + (to[1] - t.from[1]) ** 2 < (2 * TUNNEL_R) ** 2
      if (tunnels.some(mouth)) fail('Tunnel comes out in a tunnel mouth')
      // The ball is put down at the exit: never inside a wall, a bumper or another item's solid shape
      if (hole.walls.some(w => distanceToPoly(to, w.points, !!w.closed) < BALL_R + (w.thickness ?? DEFAULT_PHYSICS.wallThickness) / 2))
        fail('Tunnel comes out in a wall')
      else if (!roomAt(to)) warn('Tunnel needs room to roll out')
      if (hole.bumpers.some(bp => (to[0] - bp.at[0]) ** 2 + (to[1] - bp.at[1]) ** 2 < (bp.r + BALL_R) ** 2))
        fail('Tunnel comes out in a bumper')
      const onOther = (other: Item, k: number) =>
        k !== i && !('zone' in other) && !refused(k) && shapeOf(hole, other).footprint.some(part => pointInPolygon(to, part))
      if ((hole.items ?? []).some(onOther)) fail('Tunnel comes out on another item')
    }
    // A zone is felt: a cup or tee on it is fine
  })

  return checks
}
