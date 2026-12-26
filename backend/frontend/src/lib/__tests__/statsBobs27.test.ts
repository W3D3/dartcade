import { describe, expect, it } from 'vitest'
import type { Bobs27Stats } from '$lib/api'
import { bestGameLine, bobs27Tiles, doubleTones, endItems } from '$lib/stats/bobs27'

const stats = (over: Partial<Bobs27Stats> = {}): Bobs27Stats => ({
  range: 'days30',
  games: 7,
  average: 186.4,
  best: { score: 473, gameId: 'g1', finishedAt: '2026-12-09T20:00:00Z' },
  hits: 128,
  darts: 441,
  rounds: 21,
  scores: [],
  doubles: [],
  bestDouble: null,
  weakestDouble: null,
  ends: {
    finished: 4,
    out: [
      { from: 1, to: 5, games: 1 },
      { from: 6, to: 10, games: 1 },
      { from: 11, to: 15, games: 1 },
      { from: 16, to: 25, games: 0 },
    ],
  },
  bestGame: null,
  insights: [],
  ...over,
})

describe('bobs27Tiles', () => {
  it('says the numbers as the page shows them', () => {
    expect(bobs27Tiles(stats()).map(t => [t.label, t.value, t.sub])).toEqual([
      ['Average score', '186', '7 games'],
      ['Best score', '473', 'personal best · 9 Dec'],
      ['Doubles hit', '29%', '128 of 441 darts'],
      ['Finished all 21', '4', 'of 7 games'],
    ])
  })

  it('without games, and with games of different lengths', () => {
    const none = bobs27Tiles(stats({ games: 0, average: null, best: null, hits: 0, darts: 0, rounds: null }))
    expect(none.map(t => t.value)).toEqual(['–', '–', '–', '4'])
    expect(none[3].label).toBe('Played every double')
    expect(bobs27Tiles(stats({ best: { score: -3, gameId: 'g', finishedAt: '2026-12-09T20:00:00Z' } }))[1].value).toBe('−3')
  })
})

describe('endItems', () => {
  it('lists finished, then out by bands of doubles, the bull in the last', () => {
    expect(endItems(stats()).map(i => [i.name, i.value])).toEqual([
      ['Finished all 21', '4'],
      ['Out at D1–D5', '1'],
      ['Out at D6–D10', '1'],
      ['Out at D11–D15', '1'],
      ['Out at D16–Bull', '0'],
    ])
  })
})

describe('doubleTones', () => {
  const d = (target: number) => ({ target, hits: 3, darts: 12 })
  it("colours the server's best double lime and its weakest red, the rest (the bull too) grey", () => {
    const doubles = [d(1), d(2), d(3), d(25)]
    expect(doubleTones(stats({ doubles, bestDouble: 2, weakestDouble: 3 }))).toEqual(['plain', 'best', 'worst', 'plain'])
    expect(doubleTones(stats({ doubles }))).toEqual(['plain', 'plain', 'plain', 'plain'])
  })
})

describe('bestGameLine', () => {
  const round = (target: number, hits: number) => ({ target, darts: 3, hits, delta: hits ? hits * target * 2 : -target * 2 })
  it('names up to two misses and the bull that finished the game', () => {
    const rounds = [round(11, 0), round(16, 0), round(20, 1), round(25, 1)]
    expect(bestGameLine({ score: 473, rounds })).toBe('Only two misses: D11 and D16. Bull hit for +50 to finish on 473.')
    expect(bestGameLine({ score: 100, rounds: [round(3, 0), round(4, 1)] })).toBe('Only one miss: D3.')
  })
  it('counts three or more misses, and says nothing of a bull that was missed', () => {
    expect(bestGameLine({ score: 9, rounds: [round(1, 0), round(2, 0), round(3, 0), round(25, 0)] })).toBe('4 rounds without a hit.')
    expect(bestGameLine({ score: 400, rounds: [round(1, 1), round(2, 2)] })).toBe('A hit on every double.')
  })
})
