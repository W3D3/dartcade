import { describe, expect, it } from 'vitest'
import type { HistoryGame } from '../db/history.js'
import type { P121Detail } from '../session/types.js'
import { p121Report, type P121Game } from './p121.js'

type Seat = P121Detail['seats'][number]
type Try = Seat['tries'][number]

/** A try: its target, then made in `darts` darts on `finish` or missed after 9. */
const made = (target: number, darts: number, finish = 'D16'): Try => ({ target, made: true, darts, finish })
const missed = (target: number): Try => ({ target, made: false, darts: 9, finish: null })

function game(
  tries: Try[],
  opts: { id?: string; finished?: string; dartsPerTry?: number; doubles?: Seat['doubles']; bestRun?: Seat['bestRun'] } = {},
): P121Game {
  const seat: Seat = {
    tries,
    doubles: opts.doubles ?? [],
    dartsPerCheckout: [],
    bestRun: opts.bestRun ?? null,
    highestReached: Math.max(...tries.map(t => t.target)),
    fastest: null,
  }
  const g: HistoryGame = {
    id: opts.id ?? 'g',
    game_id: 'p121',
    config: { dartsPerTry: opts.dartsPerTry ?? 9 },
    rng_seed: 0,
    game_version: 1,
    created_at: new Date(opts.finished ?? '2026-12-10T20:00:00Z'),
    finished_at: new Date(opts.finished ?? '2026-12-10T20:00:00Z'),
    board: null,
    mySeat: 0,
    invalidated: false,
    seats: [],
  }
  return { game: g, detail: { mode: 'p121', seats: [seat] } }
}

describe('p121Report', () => {
  it('counts tries, checkouts and their darts', () => {
    const r = p121Report([game([made(121, 3), made(122, 6), missed(123)])])
    expect(r).toMatchObject({ games: 1, tries: 3, made: 2, dartsPerCheckout: 4.5, dartsAllowed: 9 })
    expect(r.darts).toEqual([
      { darts: 3, count: 1 },
      { darts: 6, count: 1 },
    ])
  })

  it('finds the highest target reached and its session', () => {
    const r = p121Report([
      game([made(121, 3), missed(122)], { id: 'low' }),
      game([made(121, 3), made(122, 3), missed(123)], { id: 'high' }),
    ])
    expect(r.highest).toMatchObject({ target: 123, gameId: 'high' })
    expect(r.sessions.map(s => s.highest)).toEqual([123, 122])
  })

  it('groups the tries in bands of five targets, the last one open-ended', () => {
    const tries = [made(121, 3), missed(125), made(126, 4), missed(131), missed(161)]
    const r = p121Report([game(tries)])
    expect(r.bands.map(b => [b.from, b.to, b.tries, b.made])).toEqual([
      [121, 125, 2, 1],
      [126, 130, 1, 1],
      [131, 135, 1, 0],
      [136, 140, 0, 0],
      [141, 145, 0, 0],
      [146, null, 1, 0],
    ])
  })

  it('lists the doubles checked out on most, and keeps the longest run of any session', () => {
    const r = p121Report([
      game([made(121, 3)], {
        doubles: [
          { label: 'D16', hits: 2, attempts: 4 },
          { label: 'D8', hits: 0, attempts: 3 },
        ],
        bestRun: { length: 2, from: 121, to: 122 },
      }),
      game([made(121, 3)], {
        doubles: [
          { label: 'D16', hits: 1, attempts: 1 },
          { label: 'D20', hits: 1, attempts: 2 },
        ],
        bestRun: { length: 4, from: 124, to: 127 },
      }),
    ])
    expect(r.doubles).toEqual([
      { label: 'D16', count: 3 },
      { label: 'D20', count: 1 },
    ])
    expect(r.bestRun).toEqual({ length: 4, from: 124, to: 127 })
  })

  describe('insights', () => {
    it('names the most common checkout and where the rate halves', () => {
      const tries = [made(121, 5), made(122, 5), made(123, 3), made(124, 5), missed(141), missed(142), made(143, 9), missed(144)]
      const r = p121Report([game(tries)])
      expect(r.insights).toContainEqual({ lead: '5', text: 'darts is your most common checkout: 3 of your 5 checkouts.' })
      expect(r.insights).toContainEqual({
        lead: '141+',
        text: 'is where it gets hard: you check out 25% of these targets, against 100% at 121–125.',
      })
    })

    it('names no most common checkout when two counts tie', () => {
      const r = p121Report([game([made(121, 3), made(122, 3), made(123, 5), made(124, 5)])])
      expect(r.insights.map(i => i.text).join()).not.toMatch(/most common/)
    })

    it('measures the month’s climb from its first session', () => {
      const r = p121Report([
        game([made(121, 3), made(122, 3), made(123, 3), missed(124)], { id: 'b', finished: '2026-12-12T20:00:00Z' }),
        game([missed(121)], { id: 'a', finished: '2026-12-02T20:00:00Z' }),
      ])
      expect(r.insights).toContainEqual({ lead: '+3', text: 'on your highest target since your first session in December.' })
    })
  })
})
