import { describe, expect, it } from 'vitest'
import type { KillerStats } from '$lib/api'
import { endItems, killerTiles, ringTitle, rivalryLine } from '$lib/stats/killer'

const stats = (over: Partial<KillerStats> = {}): KillerStats => ({
  range: 'days30',
  games: 8,
  wins: 3,
  contested: 8,
  livesTaken: 31,
  killerDarts: 5.2,
  fastestKiller: 2,
  ownHits: 4,
  ring: 'double',
  numbers: [],
  victims: [
    { name: 'Lena', taken: 11, lost: 9 },
    { name: 'Max', taken: 8, lost: 2 },
  ],
  killerGames: [],
  ends: { won: 3, second: 2, third: 2, outFirst: 1, other: 0 },
  insights: [],
  ...over,
})

describe('killerTiles', () => {
  it('says the numbers as the page shows them', () => {
    expect(killerTiles(stats()).map(t => [t.label, t.value, t.sub])).toEqual([
      ['Wins', '3', 'of 8 games · 38%'],
      ['Lives taken', '31', '3.9 per game'],
      ['Darts to become a killer', '5.2', 'average · best 2'],
      ['Own-double hits', '4', 'lives you took from yourself'],
    ])
  })

  it('names the ring the games were played on', () => {
    expect(ringTitle(stats({ ring: 'treble' }))).toBe('Treble hit rate')
    expect(killerTiles(stats({ ring: 'segment' }))[3].label).toBe('Own-number hits')
  })
})

describe('rivalryLine', () => {
  it('names whoever took the most lives back, and nobody when none did', () => {
    expect(rivalryLine(stats())).toBe('Lena took 9 of your lives, more than anyone else.')
    expect(
      rivalryLine(
        stats({
          victims: [
            { name: 'Lena', taken: 3, lost: 4 },
            { name: 'Max', taken: 2, lost: 4 },
          ],
        }),
      ),
    ).toBeNull()
    expect(rivalryLine(stats({ victims: [{ name: 'Max', taken: 2, lost: 0 }] }))).toBeNull()
  })
})

describe('endItems', () => {
  it('lists the places, further back only when a game ended there', () => {
    expect(endItems(stats()).map(e => e.name)).toEqual(['1st · last one standing', '2nd', '3rd', 'Out first'])
    expect(endItems(stats({ ends: { won: 0, second: 0, third: 0, outFirst: 0, other: 2 } })).at(-1)?.name).toBe('Further back')
  })
})
