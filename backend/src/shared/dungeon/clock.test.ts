import { describe, expect, it } from 'vitest'
import { SEGS } from '../board.js'
import { besideOnBoard, moveClock, turnClock, withClock, type Clock } from './clock.js'
import { defenceMark } from './defence.js'
import type { Hit } from './hit.js'

const S = (n: number): Hit => ({ number: n, ring: 'single', score: n })
const D = (n: number): Hit => ({ number: n, ring: 'double', score: 2 * n })
const T = (n: number): Hit => ({ number: n, ring: 'treble', score: 3 * n })
const at = (n: number, streak = 0): Clock => ({ at: n, streak })
const none = { weak: [], resist: [], immune: [] }

describe('the clock', () => {
  it('flanks its number with the two beside it on the board, wrapping past 20', () => {
    expect(besideOnBoard(1)).toEqual([20, 18])
    expect(besideOnBoard(20)).toEqual([5, 1])
    expect(besideOnBoard(5)).toEqual([12, 20])
    expect(besideOnBoard(3)).toEqual([17, 19])
  })

  it.each(SEGS.map(n => [n]))('on %i: weak there, immune beside it, every other number plain', n => {
    const d = withClock(none, at(n))
    const [left, right] = besideOnBoard(n)
    for (let m = 1; m <= 20; m++) {
      const mark = m === n ? 'weak' : m === left || m === right ? 'immune' : null
      for (const hit of [S(m), D(m), T(m)]) expect(defenceMark(d, hit), `${hit.ring} ${m}`).toBe(mark)
    }
    expect(defenceMark(d, { number: 25, ring: 'bullseye', score: 50 })).toBeNull()
  })

  it('keeps the entry’s own defences beside its own', () => {
    expect(withClock({ weak: [{ ring: 'bull' }], resist: [], immune: [] }, at(1))).toEqual({
      weak: [{ ring: 'bull' }, { number: 1 }],
      resist: [],
      immune: [{ number: 20 }, { number: 18 }],
    })
  })

  it('moves its spots to another clock number and leaves the entry’s own alone', () => {
    const own = { weak: [{ ring: 'bull' as const }], resist: [], immune: [{ number: 7 }] }
    expect(moveClock(withClock(own, at(1)), at(3))).toEqual(withClock(own, at(3)))
  })

  it('moves on by the ring of a dart on its number: single 1, double 2, treble 3, 20 wraps to 1', () => {
    expect(turnClock(at(1), S(1)).clock.at).toBe(2)
    expect(turnClock(at(1), D(1)).clock.at).toBe(3)
    expect(turnClock(at(1), T(1)).clock.at).toBe(4)
    expect(turnClock(at(20), S(20)).clock.at).toBe(1)
    expect(turnClock(at(19), T(19)).clock.at).toBe(2)
    expect(turnClock(at(20), D(20)).clock.at).toBe(2)
  })

  it('stays put and drops the streak on any other dart: another number, the bull, a miss', () => {
    for (const hit of [S(20), T(18), { number: 25, ring: 'bull', score: 25 } as Hit, { number: 0, ring: 'miss', score: 0 } as Hit])
      expect(turnClock(at(1, 2), hit)).toEqual({ clock: at(1, 0), stun: false })
  })

  it('stuns on the third clock hit in a row and starts the streak over', () => {
    let c = at(1)
    const stuns: boolean[] = []
    for (const hit of [S(1), D(2), T(4)]) {
      const r = turnClock(c, hit)
      stuns.push(r.stun)
      c = r.clock
    }
    expect(stuns).toEqual([false, false, true])
    expect(c).toEqual(at(7, 0))
  })
})
