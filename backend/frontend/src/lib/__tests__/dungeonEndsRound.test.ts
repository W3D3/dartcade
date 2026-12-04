import { describe, expect, it } from 'vitest'
import { endsRound } from '$lib/dungeon/view'
import { game } from './dungeonFixtures'

const heroes = (...hp: number[]) =>
  hp.map((h, seat) => ({ seat, classId: null, healSegment: null, hp: h, maxHp: 50, block: 0, artifacts: [] }))
const at = (currentPlayer: number, hp: number[], phase: 'battle' | 'map' = 'battle', order = hp.map((_, i) => i)) =>
  endsRound(game({ phase, currentPlayer, order, heroes: heroes(...hp) }))

describe('endsRound', () => {
  it('a solo hero is always last', () => expect(at(0, [30])).toBe(true))
  it('two heroes: the first passes, the second ends the turn', () => {
    expect(at(0, [30, 30])).toBe(false)
    expect(at(1, [30, 30])).toBe(true)
  })
  it('a downed last hero does not count: the last living one ends the turn', () => {
    expect(at(0, [30, 0])).toBe(true)
    expect(at(1, [30, 30, 0])).toBe(true)
    expect(at(0, [30, 30, 0])).toBe(false)
  })
  it('follows the throwing order the vote set, not the seat numbers', () => {
    expect(at(1, [30, 30], 'battle', [1, 0])).toBe(false)
    expect(at(0, [30, 30], 'battle', [1, 0])).toBe(true)
    expect(at(1, [0, 30], 'battle', [1, 0])).toBe(true)
  })
  it('only a fight hands over to the enemies', () => expect(at(0, [30], 'map')).toBe(false))
})
