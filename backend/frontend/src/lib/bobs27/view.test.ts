import { describe, it, expect } from 'vitest'
import { atRisk, bobs27Meta, bobs27Rules, deltaText, outLabel, roundLabel, targetOf } from './view.js'
import { bobs27Slots } from '../dartSlots.js'
import type { Bobs27Game } from '../api/game-ws'

const TARGETS = [...Array.from({ length: 20 }, (_, i) => i + 1), 25]
const game = (o: Partial<Bobs27Game> = {}): Bobs27Game => ({
  cfg: { bull: true, belowZero: 'out' },
  phase: 'game',
  round: 5,
  targets: TARGETS,
  currentPlayer: 0,
  nextPlayer: 1,
  winner: null,
  hits: 0,
  seats: [
    { score: 7, out: null, place: null, visits: [] },
    { score: 40, out: null, place: null, visits: [] },
  ],
  bullOff: null,
  currentVisitDarts: [],
  totalDarts: [],
  totalVisits: [],
  ...o,
})

describe('bobs27 view', () => {
  it('names the round, the target and the rules', () => {
    expect(targetOf(game())).toBe(5)
    expect(roundLabel(game())).toBe('Round 5 of 21')
    expect(roundLabel(game({ round: 21 }))).toBe('Bull round')
    expect(bobs27Rules({ bull: false, belowZero: 'continue' })).toBe('D1–D20 · keep going below 0')
    expect(bobs27Meta(game(), 2)).toBe('2 players · D1–D20 + Bull · Round 5 of 21')
    expect(outLabel(21, TARGETS)).toBe('Out on Bull')
  })
  it('signs what a round did', () => {
    expect(deltaText(14)).toBe('+14')
    expect(deltaText(-10)).toBe('−10')
  })
  it('warns the thrower only when a clean miss would put them out', () => {
    expect(atRisk(game(), 0)).toBe(true) // 7 - 10 < 0
    expect(atRisk(game(), 1)).toBe(false) // not throwing
    expect(atRisk(game({ hits: 1 }), 0)).toBe(false) // already safe this round
    expect(atRisk(game({ round: 3 }), 0)).toBe(false) // 7 - 6 = 1
    expect(atRisk(game({ cfg: { bull: true, belowZero: 'continue' } }), 0)).toBe(false)
  })
  it('slots show each dart as a hit or a miss, then the target', () => {
    const d = (number: number, multiplier: number) => ({
      segment: { name: `${number}`, number, bed: '', multiplier },
      score: number * multiplier,
    })
    const slots = bobs27Slots({ darts: [d(5, 2), d(5, 1)], target: 5 })
    expect(slots.map(s => [s.kind, s.points])).toEqual([
      ['thrown', '+10'],
      ['miss', '0'],
      ['suggested-next', ''],
    ])
    expect(slots[2].label).toBe('D5')
  })
})
