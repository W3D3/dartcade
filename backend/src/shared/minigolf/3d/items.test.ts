import { beforeAll, describe, it, expect } from 'vitest'
import { initPhysics3d, simulateShot3d } from './physics3d.js'
import { surfaceAt } from './items.js'
import { DEFAULT_PHYSICS as P } from '../physics.js'
import { BALL_R, type Bridge, type Hole, type PathPt, type Shot } from '../types.js'
import { LOOP_SHIFT } from './items/loop.js'
import { G } from './ground.js'

const bridge: Bridge = { from: [600, 3000], to: [600, 1500], width: 160, height: 120, ramp: 400, rails: true }
/** A wide lane with a bridge up its middle; the cup is far up, out of the way. */
const withBridge = (b: Partial<Bridge> = {}): Hole => ({
  id: 'bridge',
  name: 'Bridge',
  par: 3,
  outline: [
    [0, 0],
    [1200, 0],
    [1200, 4000],
    [0, 4000],
  ],
  walls: [],
  bumpers: [],
  slopes: [],
  items: [{ bridge: { ...bridge, ...b } }],
  tee: [600, 3700],
  cup: { at: [200, 300], r: 54 },
})
const up = (power: number): Shot => ({ dir: [0, -1], power })
const top = (path: readonly PathPt[]) => Math.max(...path.map(p => p[2] ?? 0))
const DECK_Z = bridge.height + BALL_R

beforeAll(() => initPhysics3d())

describe('bridges', () => {
  it('rolls on the deck over it and on the ground under it', () => {
    const hole = withBridge()
    expect(surfaceAt(hole, [600, 2250], 500)).toBe(120)
    expect(surfaceAt(hole, [600, 2250], BALL_R)).toBe(0)
    expect(surfaceAt(hole, [800, 2250], 500)).toBe(0)
  })

  it('carries a ball up the ramp, over the deck and down the other side', () => {
    const r = simulateShot3d(withBridge(), P, [600, 3700], up(0.8))
    const onDeck = r.path.filter(p => p[1] < 2500 && p[1] > 2000)
    expect(onDeck.length).toBeGreaterThan(0)
    for (const p of onDeck) expect(p[2]).toBeCloseTo(DECK_Z, -1)
    expect(r.rest[1]).toBeLessThan(1500)
    expect(r.rest[2]).toBeCloseTo(BALL_R, 0)
  })

  it('rolls a putt too soft for the ramp back down', () => {
    const r = simulateShot3d(withBridge(), P, [600, 3700], up(0.4))
    expect(top(r.path)).toBeGreaterThan(BALL_R + 60)
    expect(r.rest[1]).toBeGreaterThan(3000)
    expect(r.rest[2]).toBeCloseTo(BALL_R, 0)
  })

  it('rests on the deck, and the next putt starts there', () => {
    const r = simulateShot3d(withBridge(), P, [600, 3700], up(0.54))
    expect(r.rest[1]).toBeLessThan(2600)
    expect(r.rest[1]).toBeGreaterThan(1900)
    expect(r.rest[2]).toBeCloseTo(DECK_Z, 0)
    const next = simulateShot3d(withBridge(), P, r.rest, up(P.minPutt))
    expect(next.path[0][2]).toBeCloseTo(DECK_Z + 0.5, 0)
    expect(Math.min(...next.path.map(p => p[2] ?? 0))).toBeGreaterThan(DECK_Z - 2)
  })

  it('lets a ball roll under the deck', () => {
    const r = simulateShot3d(withBridge(), P, [100, 2250], { dir: [1, 0], power: 0.2 })
    expect(r.rest[0]).toBeGreaterThan(800)
    expect(top(r.path)).toBeLessThan(BALL_R + 2)
    expect(r.hits).toEqual([])
  })

  it('drops a ball off a bridge without rails, and its rails keep it on', () => {
    const askew: Shot = { dir: [0.08 / Math.hypot(0.08, 1), -1 / Math.hypot(0.08, 1)], power: 0.6 }
    const open = simulateShot3d(withBridge({ rails: false }), P, [600, 3100], askew)
    expect(top(open.path)).toBeGreaterThan(DECK_Z - 40)
    expect(open.rest[0]).toBeGreaterThan(700)
    expect(open.rest[2]).toBeCloseTo(BALL_R, 0)
    const railed = simulateShot3d(withBridge(), P, [600, 3100], askew)
    expect(railed.hits.length).toBeGreaterThan(0)
    expect(top(railed.path)).toBeGreaterThan(DECK_Z - 2)
  })

  it('plays the same putt the same way every time', () => {
    const putt = (): unknown => simulateShot3d(withBridge(), P, [600, 3700], up(0.7))
    expect(putt()).toEqual(putt())
  })
})

describe('loops', () => {
  /** A lane with a 150 mm loop 1.5 m in front of the ball, coming out to the right. */
  const laneWith = (width?: number, radius = 150): Hole => ({
    id: 'loop',
    name: 'Loop',
    par: 3,
    outline: [
      [0, 0],
      [1000, 0],
      [1000, 4000],
      [0, 4000],
    ],
    walls: [],
    bumpers: [],
    slopes: [],
    items: [{ loop: { at: [250, 2000], dir: [0, -1], radius, width } }],
    tee: [250, 3500],
    cup: { at: [100, 200], r: 54 },
  })
  const withLoop = laneWith()
  const exitLane = 250 + LOOP_SHIFT
  /** The power whose speed at the loop's foot just gets round: v² = 5 g (radius − ball) there. */
  const needed = (5 * G * (150 - BALL_R) + 2 * P.friction * 1500) / (2 * P.friction * P.maxRoll)

  // The way in is the loop's width: the default funnel and the range's two ends all play the same
  it.each([
    ['the default', undefined],
    ['the narrowest', 100],
    ['the widest', 300],
  ])('takes a fast enough putt round and out on the lane to the right, heading on (%s way in)', (_, width) => {
    expect(needed).toBeGreaterThan(0.9)
    expect(needed).toBeLessThan(0.95)
    const hole = laneWith(width)
    const r = simulateShot3d(hole, P, hole.tee, up(0.95))
    expect(top(r.path)).toBeGreaterThan(2 * 150 - BALL_R - 15)
    expect(r.rest[1]).toBeLessThan(1700)
    expect(Math.abs(r.rest[0] - exitLane)).toBeLessThan(LOOP_SHIFT / 4)
  })

  it('catches a putt aimed off the foot with a wide way in, which a bare track misses', () => {
    // 0.03 rad over the 1.5 m run puts the ball 45 mm off the track's middle at its foot: a dart's aim
    const askew: Shot = { dir: [Math.sin(0.03), -Math.cos(0.03)], power: 0.95 }
    const round = (width: number) => {
      const hole = laneWith(width, 110)
      const r = simulateShot3d(hole, P, hole.tee, askew)
      return r.rest[1] < 1700 && Math.abs(r.rest[0] - exitLane) < LOOP_SHIFT / 4
    }
    expect(round(100)).toBe(false)
    expect(round(200)).toBe(true)
    expect(round(300)).toBe(true)
  })

  it('drops a putt too slow for the top back out the way it came', () => {
    for (const power of [0.8, 0.9]) {
      const bare = laneWith(100)
      const r = simulateShot3d(bare, P, bare.tee, up(power))
      expect(top(r.path), `power ${power}`).toBeGreaterThan(150)
      expect(r.rest[1], `power ${power}`).toBeGreaterThan(2000)
    }
  })

  it('plays the same putt the same way every time', () => {
    const putt = (): unknown => simulateShot3d(withLoop, P, withLoop.tee, up(0.97))
    expect(putt()).toEqual(putt())
  })
})
