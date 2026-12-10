import { describe, expect, it } from 'vitest'
import { missionAim } from './missionAim.js'
import { BULL, pointFor } from './accuracy.js'
import { R, segmentAt } from '../shared/board.js'
import type { Need } from '../shared/missions/steps.js'

// The segment an aim lands in when the dart flies true
const bed = (need: Need, thrown = 0) => {
  const aim = missionAim(need, thrown)
  return aim === 'takeout' ? aim : segmentAt(aim.x, aim.y).name
}
const visit = (compare: 'at_least' | 'at_most' | 'exactly' | 'not', points: number, scored = 0): Need => ({
  kind: 'visit',
  compare,
  points,
  scored,
})

describe('missionAim', () => {
  it('aims at a hit target: any segment at its treble, a single at the inner single, either bull at the centre', () => {
    expect(bed({ kind: 'hit', target: '20' })).toBe('T20')
    expect(bed({ kind: 'hit', target: 'S7' })).toBe('S7')
    const single = missionAim({ kind: 'hit', target: 'S7' }, 0)
    // The single between the bull and the treble
    expect(single !== 'takeout' && Math.hypot(single.x, single.y)).toBeLessThan(R.si)
    expect(bed({ kind: 'hit', target: 'D16' })).toBe('D16')
    expect(missionAim({ kind: 'hit', target: 'B' }, 0)).toEqual(BULL)
  })

  it("aims for a number's marks at its treble, the bull's at the centre", () => {
    expect(bed({ kind: 'marks', number: 17 })).toBe('T17')
    expect(missionAim({ kind: 'marks', number: 25 }, 0)).toEqual(BULL)
  })

  it('checks a score out under the step finish, and scores treble 20 for points', () => {
    expect(bed({ kind: 'finish', left: 40, finish: 'double' }, 2)).toBe('D20')
    expect(bed({ kind: 'finish', left: 20, finish: 'single' }, 2)).toBe('S20')
    expect(missionAim({ kind: 'points' }, 1)).toEqual(pointFor('T20'))
  })

  it("plays a visit step's measure", () => {
    expect(bed(visit('at_least', 100))).toBe('T20')
    // One low dart, then out
    expect(bed(visit('at_most', 10))).toBe('S1')
    expect(bed(visit('at_most', 10, 1), 1)).toBe('takeout')
    // Exactly: the rest as a straight-out checkout, out once it is met
    expect(bed(visit('exactly', 26, 20), 1)).toBe('S6')
    expect(bed(visit('exactly', 26, 26), 2)).toBe('takeout')
    // A 0 visit: a dart off the board
    expect(bed(visit('exactly', 0))).toMatch(/^M/)
    // Not: out once the visit differs
    expect(bed(visit('not', 60, 20), 1)).toBe('takeout')
    expect(bed(visit('not', 60, 60), 1)).toBe('T20')
  })
})
