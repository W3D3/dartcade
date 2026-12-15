import { describe, expect, it } from 'vitest'
import type { CricketStats } from '$lib/api'
import { closeItems, cricketTiles, marksPerDart } from '$lib/stats/cricket'

const stats = (over: Partial<CricketStats> = {}): CricketStats => ({
  range: 'days30',
  games: 9,
  wins: 5,
  contested: 9,
  mpr: 2.4,
  bestLeg: { mpr: 3.6, gameId: 'g', finishedAt: '2026-12-02T20:00:00Z' },
  fivePlus: 14,
  legs: [],
  numbers: [
    { target: 20, darts: 10, marks: 16 },
    { target: 25, darts: 0, marks: 0 },
  ],
  closes: [
    { target: 20, round: 2.1, legs: 9 },
    { target: 25, round: null, legs: 0 },
  ],
  rounds: [],
  insights: [],
  ...over,
})

describe('cricketTiles', () => {
  it('says the numbers as the page shows them', () => {
    expect(cricketTiles(stats()).map(t => [t.value, t.sub])).toEqual([
      ['2.4', 'MPR · 9 games'],
      ['56%', '5 of 9 games'],
      ['3.6', 'MPR · 2 Dec'],
      ['14', '1.6 per game'],
    ])
  })

  it('shows dashes, not zeros, without anything to count', () => {
    const values = cricketTiles(stats({ games: 0, wins: 0, contested: 0, mpr: null, bestLeg: null, fivePlus: 0 })).map(t => t.value)
    expect(values).toEqual(['–', '–', '–', '0'])
  })
})

describe('marksPerDart', () => {
  it('leaves a number no dart landed on empty', () => {
    expect(marksPerDart(stats())).toEqual([1.6, null])
  })
})

describe('closeItems', () => {
  it('names the bull and says when a number was never closed', () => {
    expect(closeItems(stats()).map(i => [i.name, i.value])).toEqual([
      ['20', 'round 2.1'],
      ['Bull', 'never'],
    ])
  })
})
