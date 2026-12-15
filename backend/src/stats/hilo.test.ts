import { describe, expect, it } from 'vitest'
import type { HistoryGame } from '../db/history.js'
import type { HiloDetail } from '../session/types.js'
import { hiloReport, type HiloGame } from './hilo.js'

type Outcome = HiloDetail['visits'][number]['outcome']
const START = { high: 100, low: 50 }

/** A game from its visits as [seat, round, total]; each visit's outcome and the bars after it follow
 *  the rules (bars back to the start on a life lost), a 0 counting as a miss. */
function game(
  visits: [number, number, number][],
  opts: { id?: string; finished?: string; places?: number[]; outRound?: number | null } = {},
): HiloGame {
  let bars = START
  const out = visits.map(([seat, round, total]) => {
    const outcome: Outcome = total === 0 ? 'miss' : total > bars.high ? 'high' : total < bars.low ? 'low' : 'between'
    bars = outcome === 'high' ? { ...bars, high: total } : outcome === 'low' ? { ...bars, low: total } : START
    return { seat, round, total, outcome, ...bars }
  })
  const places = opts.places ?? [1, 2]
  const g: HistoryGame = {
    id: opts.id ?? 'g',
    game_id: 'hilo',
    config: {},
    rng_seed: 0,
    game_version: 1,
    created_at: new Date(opts.finished ?? '2026-12-10T20:00:00Z'),
    finished_at: new Date(opts.finished ?? '2026-12-10T20:00:00Z'),
    board: null,
    mySeat: 0,
    invalidated: false,
    seats: [],
  }
  const seats = places.map((place, i) => ({ place, outRound: i === 0 ? (opts.outRound ?? null) : null, livesLeft: 0 }))
  return { game: g, detail: { mode: 'hilo', start: START, visits: out, seats } }
}

describe('hiloReport', () => {
  it('sorts the user’s lives lost into between the bars, near a bar and a miss', () => {
    // 120 sets a high; 75 is between 120 and 50 by far; back to 100/50, 97 is between by 3; then a miss
    const r = hiloReport([
      game([
        [0, 1, 120],
        [1, 1, 130],
        [0, 2, 75],
        [0, 3, 97],
        [0, 4, 0],
      ]),
    ])
    expect(r).toMatchObject({ visits: 4, survived: 1, lives: { between: 1, near: 1, miss: 1 } })
  })

  it('finds the longest run of visits without a life lost', () => {
    const r = hiloReport([
      game([
        [0, 1, 120],
        [0, 2, 140],
        [0, 3, 75],
        [0, 4, 120],
        [0, 5, 30],
        [0, 6, 160],
      ]),
    ])
    expect(r.longestRun).toBe(3)
  })

  it('bins the scores by 20, with 180 on its own, and finds the usual range', () => {
    const r = hiloReport([
      game([
        [0, 1, 0],
        [0, 2, 179],
        [0, 3, 180],
        [0, 4, 61],
        [0, 5, 65],
      ]),
    ])
    expect(r.scores).toEqual([1, 0, 0, 2, 0, 0, 0, 0, 1, 1])
    expect(r.usual).toEqual({ from: 3, to: 8 })
  })

  it('counts wins and the average place over games with someone to beat', () => {
    const r = hiloReport([
      game([[0, 1, 120]], { places: [1, 2, 3] }),
      game([[0, 1, 120]], { places: [3, 1, 2, 4] }),
      game([[0, 1, 120]], { places: [1] }),
    ])
    expect(r).toMatchObject({ games: 3, wins: 1, contested: 2, averagePlace: 2, seats: { min: 3, max: 4 } })
  })

  it('takes the rounds lasted from the round the user went out, else the game’s last round', () => {
    const r = hiloReport([
      game([[0, 4, 120]], { id: 'kept', finished: '2026-12-12T20:00:00Z' }),
      game([[0, 2, 120]], { id: 'out', finished: '2026-12-02T20:00:00Z', outRound: 6 }),
    ])
    expect(r.rounds.map(x => [x.gameId, x.rounds])).toEqual([
      ['out', 6],
      ['kept', 4],
    ])
  })

  it('finds the highest and lowest bars set, and the usual ones', () => {
    const r = hiloReport([
      game([
        [0, 1, 120],
        [0, 2, 140],
        [0, 3, 40],
        [0, 4, 3],
      ]),
    ])
    expect(r.bars).toEqual({ highestHigh: 140, lowestLow: 3, usualHigh: 130, usualLow: 22 })
  })

  describe('insights', () => {
    it('names the comfort zone, the lowest LOW and the round that costs most lives', () => {
      // Three games: 120 sets a high, round 2 loses a life between 120 and 50, 41 sets a low
      const games = [1, 2, 3].map(i =>
        game(
          [
            [0, 1, 120],
            [0, 2, 75],
            [0, 3, 41],
          ],
          { id: `g${i}` },
        ),
      )
      const r = hiloReport(games)
      expect(r.insights).toContainEqual({ lead: '40–79', text: 'is your comfort zone: 67% of your visits land there.' })
      expect(r.insights).toContainEqual({ lead: '41', text: 'is the lowest LOW you set.' })
      expect(r.insights).toContainEqual({
        lead: 'Rd 2',
        text: 'is where you lose most lives: the bars are 70 apart on average when you do.',
      })
    })

    it('names no round when two rounds cost as many lives', () => {
      // Every game loses a life in round 1 and in round 2
      const games = [1, 2, 3].map(i =>
        game(
          [
            [0, 1, 70],
            [0, 2, 75],
            [0, 3, 41],
          ],
          { id: `g${i}` },
        ),
      )
      expect(hiloReport(games).insights.map(i => i.lead)).not.toContain('Rd 1')
    })
  })
})
