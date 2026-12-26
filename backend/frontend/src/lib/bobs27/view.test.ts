import { describe, it, expect } from 'vitest'
import {
  bobs27Meta,
  bobs27Rules,
  deltaText,
  doublesOf,
  maxFromHere,
  mustHit,
  outLine,
  riskStat,
  roundPips,
  scoresAfter,
  seatLine,
  targetOf,
  visitStat,
} from './view.js'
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

const dart = (number: number, multiplier: 1 | 2) => ({
  segment: { name: `${number}`, number, bed: multiplier === 2 ? ('Double' as const) : ('Single' as const), multiplier },
  score: number * multiplier,
})

describe('bobs27 view', () => {
  it('names the round, the target and the rules', () => {
    expect(targetOf(game())).toBe(5)
    expect(bobs27Rules({ bull: false, belowZero: 'continue' })).toBe('D1 to D20 · keep going below 0')
    expect(bobs27Rules({ bull: true, belowZero: 'out' })).toBe('D1 to Bull · out at 0 or below')
    expect(bobs27Meta(game(), 2)).toBe('2 players · out at 0 or below · Round 5')
    expect(bobs27Meta(game(), 1)).toBe('Practice · 1 player · out at 0 or below')
  })
  it('signs what a round did', () => {
    expect(deltaText(14)).toBe('+14')
    expect(deltaText(-10)).toBe('−10')
    expect(deltaText(0)).toBe('0')
  })
  it('a player must hit when a round without a hit would put them out', () => {
    expect(mustHit(game(), 0)).toBe(true) // 7 - 10 < 0, throwing
    expect(mustHit(game(), 1)).toBe(false) // 40 - 10 = 30
    expect(mustHit(game({ seats: [game().seats[1], game().seats[0]], nextPlayer: 1 }), 1)).toBe(true) // waiting, still to throw D5
    expect(mustHit(game({ hits: 1 }), 0)).toBe(false) // already safe this round
    expect(mustHit(game({ round: 3 }), 0)).toBe(false) // 7 - 6 = 1
    expect(mustHit(game({ cfg: { bull: true, belowZero: 'continue' } }), 0)).toBe(false)
    const thrown = game({
      currentPlayer: 1,
      seats: [{ score: 7, out: null, place: null, visits: [{ round: 5, darts: 3, hits: 1, delta: 10 }] }, game().seats[1]],
    })
    expect(mustHit(thrown, 0)).toBe(false) // threw this double already
  })
  it("tells each player's round and what a miss would do", () => {
    const g = game({
      round: 2,
      currentPlayer: 1,
      nextPlayer: 0,
      seats: [
        { score: 3, out: null, place: null, visits: [{ round: 1, darts: 3, hits: 0, delta: -2 }] },
        { score: 31, out: null, place: null, visits: [{ round: 1, darts: 3, hits: 1, delta: 2 }] },
      ],
      currentVisitDarts: [dart(2, 2), dart(2, 1)],
      hits: 1,
    })
    expect(visitStat(g, 1)).toEqual({ label: 'This visit', value: '+4', sub: '1 hit · was 27', tone: 'accent' })
    expect(visitStat(g, 0)).toEqual({ label: 'Last visit', value: '−2', sub: 'no hit on D1', tone: 'loss' })
    expect(riskStat(g, 0, 'Ann')).toEqual({ label: 'No hit on D2', value: '3 → −1', sub: 'out · one hit keeps Ann in', tone: 'danger' })
    expect(riskStat(g, 1, 'Ben')).toEqual({ label: 'Doubles hit', value: '2 / 5', sub: '40%', tone: 'plain' })
    expect(seatLine(g, 0)).toBe('Must hit · no hit → −1, out')
    expect(roundPips(g, 1)).toEqual(['hit', 'miss', 'open'])
    expect(roundPips(g, 0)).toEqual(['open', 'open', 'open'])
    expect(doublesOf(g, 1)).toEqual({ hits: 2, darts: 5 })
    expect(scoresAfter(g.seats[1].visits)).toEqual([29])
  })
  it('the most a player can still finish on counts every dart left as a hit', () => {
    const solo = game({
      seats: [{ score: 85, out: null, place: null, visits: [] }],
      round: 9,
      hits: 1,
      currentVisitDarts: [dart(9, 2), dart(9, 1)],
    })
    expect(maxFromHere(solo, 0)).toBe(1243)
  })
  it('an out player ranks behind everyone still in', () => {
    const g = game({
      seats: [
        { score: -3, out: 3, place: null, visits: [] },
        { score: 40, out: null, place: null, visits: [] },
      ],
    })
    expect(outLine(g, 0)).toBe('Out at D3 · score went to −3 · 2nd')
    expect(seatLine(g, 0)).toBe('Out at D3')
  })
  it('slots show each dart as a hit or a miss, then the target', () => {
    const d = (number: number, multiplier: number) => ({
      segment: { name: `${number}`, number, bed: '', multiplier },
      score: number * multiplier,
    })
    const slots = bobs27Slots({ darts: [d(5, 2), d(5, 1)], target: 5 })
    expect(slots.map(s => [s.kind, s.points])).toEqual([
      ['thrown', '+10'],
      ['miss', 'No hit'],
      ['suggested-next', ''],
    ])
    expect(slots[2]).toMatchObject({ label: 'D5', foot: 'Dart 3' })
  })
})
