import { describe, expect, it } from 'vitest'
import type { P121Stats } from '$lib/api'
import { bandName, dartColumns, doubleItems, p121Tiles } from '$lib/stats/p121'

const stats = (over: Partial<P121Stats> = {}): P121Stats => ({
  range: 'days30',
  games: 14,
  tries: 71,
  made: 46,
  highest: { target: 139, gameId: 'g', finishedAt: '2026-12-04T20:00:00Z' },
  dartsPerCheckout: 6.4,
  dartsAllowed: 9,
  bestRun: { length: 9, from: 121, to: 129 },
  sessions: [],
  bands: [],
  darts: [
    { darts: 3, count: 9 },
    { darts: 5, count: 14 },
  ],
  doubles: [
    { label: 'D16', count: 14 },
    { label: 'D20', count: 7 },
  ],
  insights: [],
  ...over,
})

describe('p121Tiles', () => {
  it('says the numbers as the page shows them', () => {
    expect(p121Tiles(stats()).map(t => [t.value, t.sub])).toEqual([
      ['139', 'reached · 4 Dec'],
      ['65%', '46 of 71 targets'],
      ['6.4', 'average of 9 allowed'],
      ['9', 'checkouts in a row'],
    ])
  })
})

describe('dartColumns', () => {
  it('fills every count up to the darts allowed', () => {
    expect(dartColumns(stats()).map(c => c.count)).toEqual([9, 0, 14, 0, 0, 0, 0])
    expect(dartColumns(stats({ darts: [] }))).toEqual([])
  })
})

describe('bands and doubles', () => {
  it('names a band by its first target, the last open-ended', () => {
    expect(bandName({ from: 121, to: 125, tries: 1, made: 1 })).toBe('121–')
    expect(bandName({ from: 146, to: null, tries: 1, made: 0 })).toBe('146+')
  })

  it('fills each double’s bar against the most used, that one bright', () => {
    expect(doubleItems(stats()).map(d => [d.name, d.fill, d.bright])).toEqual([
      ['D16', 1, true],
      ['D20', 0.5, false],
    ])
  })
})
