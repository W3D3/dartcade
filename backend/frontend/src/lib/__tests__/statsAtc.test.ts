import { describe, expect, it } from 'vitest'
import type { AtcStats } from '$lib/api'
import { atcTiles, chipTone, driftLine, finishNote, missRows, targetSeries } from '$lib/stats/atc'

const stats = (over: Partial<AtcStats> = {}): AtcStats => ({
  range: 'days30',
  games: 6,
  finished: 6,
  bestFinish: { darts: 52, gameId: 'g', finishedAt: '2026-12-14T20:00:00Z' },
  averageFinish: 58.2,
  darts: 58,
  hits: 21,
  streak: { length: 4, from: 13, to: 16 },
  targets: [
    { target: 1, darts: 2.4, tries: 6 },
    { target: 20, darts: 1.6, tries: 6 },
    { target: 25, darts: 5.8, tries: 6 },
    { target: 2, darts: null, tries: 0 },
  ],
  overall: 2.8,
  finishes: [],
  bestGame: [],
  misses: { left: 91, right: 73, other: 58 },
  insights: [],
  ...over,
})

describe('atcTiles', () => {
  it('says the numbers as the page shows them', () => {
    expect(atcTiles(stats()).map(t => [t.value, t.sub])).toEqual([
      ['52', 'darts · 14 Dec'],
      ['58', 'darts · 6 games'],
      ['36%', '21 targets in 58 darts'],
      ['4', 'targets in a row · 13 → 16'],
    ])
  })

  it('shows dashes without a finished game', () => {
    const values = atcTiles(stats({ finished: 0, bestFinish: null, averageFinish: null, darts: 0, hits: 0, streak: null })).map(
      t => t.value,
    )
    expect(values).toEqual(['–', '–', '–', '–'])
  })
})

describe('targetSeries', () => {
  it('picks out the hardest and easiest target, the rest dimmed', () => {
    expect(targetSeries(stats())).toEqual({ picked: [null, 1.6, 5.8, null], rest: [2.4, null, null, null] })
  })
})

describe('misses', () => {
  it('shares the misses out and says which way they lean', () => {
    expect(missRows(stats().misses).map(r => r.value)).toEqual(['41%', '33%', '26%'])
    expect(driftLine(stats().misses)).toMatch(/^You drift anticlockwise/)
    expect(driftLine({ left: 1, right: 4, other: 0 })).toMatch(/^You drift clockwise/)
    expect(driftLine({ left: 0, right: 0, other: 3 })).toBeNull()
  })
})

describe('chipTone', () => {
  it('sorts a target by the darts it took', () => {
    expect([0, 1, 2, 3, 4].map(chipTone)).toEqual(['skipped', 'first', 'few', 'few', 'many'])
  })
})

describe('a game played but not finished', () => {
  const open = stats({
    games: 1,
    finished: 0,
    bestFinish: null,
    averageFinish: null,
    targets: [{ target: 9, darts: 5, tries: 1 }],
    overall: 5,
  })

  it('says why the finish tiles are empty, never "0 games"', () => {
    expect(
      atcTiles(open)
        .slice(0, 2)
        .map(t => [t.value, t.sub]),
    ).toEqual([
      ['–', 'Finish a game to see this'],
      ['–', 'Finish a game to see this'],
    ])
  })

  it('counts what the chart averages: the targets reached, not the finished games', () => {
    expect(finishNote(open)).toBe('Average over 1 target reached · dashed line = 5.0 overall')
  })

  it('counts every target reached across games', () => {
    expect(finishNote(stats())).toBe('Average over 18 targets reached · dashed line = 2.8 overall')
  })
})
