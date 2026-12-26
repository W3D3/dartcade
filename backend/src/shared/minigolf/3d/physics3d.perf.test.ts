// A benchmark, not in the default run (`npm run test:perf`): timings flake under the parallel suite.
import { beforeAll, it, expect } from 'vitest'
import { initPhysics3d, simulateShot3d } from './physics3d.js'
import { testCourse } from '../courses/test.js'
import { DEFAULT_PHYSICS as P } from '../physics.js'
import { bakeOutline } from '../bake.js'
import type { Hole, Pt, Shape } from '../types.js'

/** Per full-power shot, ms: a real cup and ground matter more than speed; the shot cache plays each dart once. */
const SHOT_LIMIT = 150

beforeAll(() => initPhysics3d())

// A lane with a round green at its end: a baked outline has many short rails
const lane: Pt[] = [
  [0, 0],
  [600, 0],
  [600, 2000],
  [0, 2000],
]
const shape: Shape = { corners: lane, curves: lane.map(() => null), circles: [{ center: [300, 0], r: 450 }] }
const baked = bakeOutline(shape)
if (!baked.ok) throw new Error(baked.reason)
const keyhole: Hole = {
  id: 'keyhole',
  name: 'Keyhole',
  par: 2,
  outline: baked.outline,
  shape,
  walls: [],
  bumpers: [],
  slopes: [],
  tee: [300, 1700],
  cup: { at: [300, -150], r: 80 },
}

// The keyhole with a railed bridge up its lane: a second trimesh and its rail blocks
const bridged: Hole = {
  ...keyhole,
  id: 'bridged',
  items: [{ bridge: { from: [300, 1500], to: [300, 500], width: 160, height: 120, ramp: 400, rails: true } }],
}

// And a loop up its lane: the ball rides a curved sheet, its fastest contact
const looped: Hole = { ...keyhole, id: 'looped', items: [{ loop: { at: [300, 1200], dir: [0, -1], radius: 120 } }] }

it(`plays a full-power shot on every test hole in under ${SHOT_LIMIT} ms`, () => {
  for (const h of [...testCourse.holes, keyhole, bridged, looped]) {
    simulateShot3d(h, P, h.tee, { dir: [0, -1], power: 1 }) // warm up
    // The fastest of 10, so a passing hiccup on the machine can't fail it
    let fastest = Infinity
    for (let k = 0; k < 10; k++) {
      const t0 = performance.now()
      simulateShot3d(h, P, h.tee, { dir: [0, -1], power: 1 })
      fastest = Math.min(fastest, performance.now() - t0)
    }
    expect(fastest, h.id).toBeLessThan(SHOT_LIMIT)
  }
})
