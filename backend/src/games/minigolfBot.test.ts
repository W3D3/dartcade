// The Minigolf bot playing the official courses through the reducer, seeded: the same rounds every run.
// Whole rounds with the 3D physics take seconds, hence the longer timeouts.
import { describe, expect, it } from 'vitest'
import { minigolfModule as m, type MinigolfState } from './minigolf.js'
import { supportsBots } from './index.js'
import { COURSES } from '../shared/minigolf/courses/index.js'
import { minigolfAim, puttTarget } from '../bots/minigolfAim.js'
import { throwAt } from '../bots/accuracy.js'
import { sigmaForLevel } from '../bots/levels.js'
import { manualDart } from '../session/manualDart.js'
import { seededRng, type Rng } from '../session/rng.js'
import { shotFromDart } from '../shared/minigolf/shot.js'
import { DEFAULT_PHYSICS } from '../shared/minigolf/physics.js'
import { ROLL_DELAY_MS, rollMs } from '../shared/minigolf/roll.js'
import type { BoardEvent } from '../session/types.js'

const course = (id: string) => COURSES.find(c => c.id === id)!
const OPENED: BoardEvent = { kind: 'visit.opened', data: {} }
const TAKEOUT: BoardEvent = { kind: 'takeout.finished', data: {} }

/** One round of a course by bots of `levels`, as the scheduler plays it; the strokes per hole and seat. */
function round(courseId: string, levels: number[], rng: Rng): MinigolfState {
  let s = m.init(
    { ...m.defaultConfig, course: courseId },
    levels.map((_, i) => ({ name: `P${i}` })),
    rng,
  )
  for (let visits = 0; !s.finished; visits++) {
    if (visits > 500) throw new Error('no result after 500 visits')
    if (s.paused) {
      s = m.onUserAction(s, { type: 'minigolf_next_hole' }).state
      continue
    }
    s = m.onBoardEvent(s, OPENED).state
    const up = m.getCurrentPlayer(s)
    for (let d = 0; d < 3; d++) {
      const target = m.botTarget!(s, up, d)
      if (!target || target === 'takeout' || 'type' in target) break
      const { segment, coords } = throwAt(target, sigmaForLevel(levels[up]), rng)
      s = m.onBoardEvent(s, {
        kind: 'dart.detected',
        data: { visit_id: 'v', index: d, dart: manualDart(segment, coords), source_seq: 0 },
      }).state
    }
    s = m.onBoardEvent(s, TAKEOUT).state
  }
  return s
}

const strokes = (s: MinigolfState, seat = 0) => s.scores.map(row => row[seat] ?? 0)

describe('minigolf bots', () => {
  it('can be seated', () => {
    expect(supportsBots('minigolf')).toBe(true)
  })

  it('putt straight at the cup when the line is clear, else at the corner of the way around', () => {
    const [straight, dogleg] = course('test').holes
    expect(puttTarget(straight, straight.tee)).toEqual({ to: straight.cup.at, cup: true })
    const bend = puttTarget(dogleg, dogleg.tee)
    expect(bend.cup).toBe(false)
    // The dart that aim asks for makes a putt towards that corner
    const shot = shotFromDart(minigolfAim(dogleg, DEFAULT_PHYSICS, dogleg.tee), dogleg.tee, dogleg.cup.at, DEFAULT_PHYSICS)
    const [dx, dy] = [bend.to[0] - dogleg.tee[0], bend.to[1] - dogleg.tee[1]]
    const len = Math.hypot(dx, dy)
    expect(shot!.dir[0] * (dx / len) + shot!.dir[1] * (dy / len)).toBeCloseTo(1, 5)
  })

  it('wait for the stroke just kept to roll on screen before the next try, and no longer', () => {
    const players = [{ name: 'A' }, { name: 'B' }]
    let s = m.init({ ...m.defaultConfig, course: 'greenhorn' }, players)
    expect(m.botWait!(s)).toBe(0)
    // A keeps a putt: the roll plays until the next player's first dart
    const putt = {
      kind: 'dart.detected',
      data: {
        visit_id: 'v',
        index: 0,
        dart: manualDart({ name: 'S20', number: 20, bed: 'SingleOuter', multiplier: 1 }, { x: 0, y: 0.5 }),
        source_seq: 0,
      },
    } as const
    s = m.onBoardEvent(m.onBoardEvent(m.onBoardEvent(s, OPENED).state, putt).state, TAKEOUT).state
    const k = s.lastStroke!.result!
    expect(m.botWait!(s)).toBe(
      rollMs(
        k.path,
        (k.others ?? []).map(o => o.path),
        s.holes[0].cup.at,
      ),
    )
    expect(m.botWait!(s)).toBeGreaterThan(ROLL_DELAY_MS)
    // B's first try ends the roll on every screen: nothing more to wait for
    s = m.onBoardEvent(m.onBoardEvent(s, OPENED).state, putt).state
    expect(m.botWait!(s)).toBe(0)
  })

  it('at the top level, play every hole of the beginner course within par + 2', () => {
    const rng = seededRng(1)
    const greenhorn = course('greenhorn')
    for (let r = 0; r < 3; r++) {
      const s = round('greenhorn', [20], rng)
      strokes(s).forEach((n, i) => expect(n, greenhorn.holes[i].name).toBeLessThanOrEqual(greenhorn.holes[i].par + 2))
    }
  }, 60_000)

  it('at the top level, hole out on nearly every official hole', () => {
    const rng = seededRng(2)
    const results = COURSES.filter(c => c.id !== 'test').flatMap(c => strokes(round(c.id, [20], rng)))
    const holed = results.filter(n => n <= m.defaultConfig.maxStrokes).length
    expect(holed / results.length).toBeGreaterThan(0.85)
  }, 60_000)

  it('play a two-bot game to the end, and take fewer strokes the higher their level', () => {
    const rng = seededRng(3)
    let [low, high] = [0, 0]
    for (let r = 0; r < 3; r++) {
      const s = round('greenhorn', [6, 20], rng)
      low += strokes(s, 0).reduce((a, b) => a + b, 0)
      high += strokes(s, 1).reduce((a, b) => a + b, 0)
    }
    expect(high).toBeLessThan(low)
  }, 60_000)
})
