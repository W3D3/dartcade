import { describe, expect, it } from 'vitest'
import type { RoomType } from './content/rooms.js'
import type { Difficulty } from './rules.js'
import { dungeonPayout, xpFor } from './xp.js'

// A path of `floors` rooms ending in the boss, with an elite on floor 4 and floor 7 when it reaches them
const path = (floors: number): { type: RoomType }[] =>
  Array.from({ length: floors }, (_, i) => ({ type: i === floors - 1 ? 'boss' : i === 3 || i === 6 ? 'elite' : 'fight' }))
const run = (difficulty: Difficulty, floors: number, outcome: 'victory' | 'defeat' | null, cleared = floors, dev = false) => ({
  outcome,
  difficulty,
  cleared,
  path: path(floors),
  dev,
})

describe('xpFor', () => {
  it('pays a win by length and difficulty: a long Expert run about 650, a short Easy one much less', () => {
    expect(xpFor(run('expert', 9, 'victory'))).toBe(655)
    expect(xpFor(run('hard', 7, 'victory'))).toBe(415)
    expect(xpFor(run('medium', 9, 'victory'))).toBe(410)
    expect(xpFor(run('easy', 5, 'victory'))).toBe(150)
  })

  it('the boss is part of a win only', () => {
    // Medium, 9 floors: 8 rooms × 35 + 2 elites × 20 + the boss's 90
    expect(xpFor(run('medium', 9, 'victory'))).toBe(8 * 35 + 2 * 20 + 90)
    expect(xpFor(run('medium', 9, 'defeat', 8))).toBe((8 * 35 + 2 * 20) * 0.75)
  })

  it('a lost run keeps less, by the rooms it cleared', () => {
    const lost = [0, 3, 6, 8].map(cleared => xpFor(run('expert', 9, 'defeat', cleared)))
    expect(lost).toEqual([0, 125, 275, 385])
    expect(lost.at(-1)).toBeLessThan(xpFor(run('expert', 9, 'victory')))
  })

  it('pays nothing for a run that is still going or was given up, nor one a DEV shortcut touched', () => {
    expect(xpFor(run('expert', 9, null, 4))).toBe(0)
    expect(xpFor(run('expert', 9, 'victory', 9, true))).toBe(0)
    expect(xpFor(run('easy', 5, 'defeat', 2, true))).toBe(0)
  })
})

describe('dungeonPayout', () => {
  it("pays the day's first two runs in full, the next two half, then nothing", () => {
    expect([0, 1, 2, 3, 4, 9].map(paid => dungeonPayout(410, paid))).toEqual([410, 410, 205, 205, 0, 0])
  })
})
