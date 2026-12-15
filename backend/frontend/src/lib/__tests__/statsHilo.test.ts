import { describe, expect, it } from 'vitest'
import type { HiloStats } from '$lib/api'
import { hiloTiles, lifeItems, nearLine, scoreSeries } from '$lib/stats/hilo'

const stats = (over: Partial<HiloStats> = {}): HiloStats => ({
  range: 'days30',
  games: 11,
  wins: 4,
  contested: 11,
  averagePlace: 2.1,
  seats: { min: 3, max: 4 },
  visits: 94,
  survived: 60,
  longestRun: 9,
  lives: { between: 18, miss: 5, near: 7 },
  scores: [3, 6, 14, 22, 19, 12, 8, 5, 3, 2],
  usual: { from: 2, to: 4 },
  rounds: [],
  bars: { highestHigh: 140, lowestLow: 3, usualHigh: 96, usualLow: 12 },
  insights: [],
  ...over,
})

describe('hiloTiles', () => {
  it('says the numbers as the page shows them', () => {
    expect(hiloTiles(stats()).map(t => [t.value, t.sub])).toEqual([
      ['4', 'of 11 games · 36%'],
      ['2.1', 'in 3–4 player games'],
      ['64%', 'of 94 visits'],
      ['9', 'visits without losing a life'],
    ])
    expect(hiloTiles(stats({ seats: { min: 2, max: 2 } }))[1].sub).toBe('in 2 player games')
  })
})

describe('lives', () => {
  it('lists how lives were lost and says how many went by 5 points or fewer', () => {
    expect(lifeItems(stats()).map(i => [i.name, i.value])).toEqual([
      ['Between the bars', '18'],
      ['Missed the board or stopped short', '5'],
      ['Within 5 points of a bar', '7'],
    ])
    expect(nearLine(stats())).toBe('7 lives went by 5 points or fewer.')
    expect(nearLine(stats({ lives: { between: 1, miss: 0, near: 0 } }))).toBeNull()
  })
})

describe('scoreSeries', () => {
  it('picks out the usual range', () => {
    expect(scoreSeries(stats()).usual).toEqual([null, null, 14, 22, 19, null, null, null, null, null])
  })
})
