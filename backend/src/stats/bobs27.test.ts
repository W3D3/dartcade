import { describe, expect, it } from 'vitest'
import type { HistoryGame } from '../db/history.js'
import type { Bobs27Detail } from '../session/types.js'
import { bobs27Report, type Bobs27Game } from './bobs27.js'

const TARGETS = [...Array.from({ length: 20 }, (_, i) => i + 1), 25]

/**
 * A game where the user (seat 0) hits `hits[i]` of three darts at round i + 1, until the rounds run
 * out or the score goes below zero (out there). Another seat plays alongside with no hits.
 */
function game(hits: number[], opts: { id?: string; at?: string; targets?: number[] } = {}): Bobs27Game {
  const targets = opts.targets ?? TARGETS
  const visits: Bobs27Detail['visits'] = []
  let score = 27
  let out: number | null = null
  for (const [i, h] of hits.entries()) {
    const target = targets[i]
    const delta = h > 0 ? h * target * 2 : -target * 2
    score += delta
    visits.push({ seat: 0, round: i + 1, target, darts: 3, hits: h, delta, score })
    visits.push({ seat: 1, round: i + 1, target, darts: 3, hits: 0, delta: -target * 2, score: 0 })
    if (score < 0) {
      out = i + 1
      break
    }
  }
  const at = new Date(opts.at ?? '2026-12-10T20:00:00Z')
  const g: HistoryGame = {
    id: opts.id ?? 'g',
    game_id: 'bobs27',
    config: {},
    rng_seed: 0,
    game_version: 1,
    created_at: at,
    finished_at: at,
    board: null,
    mySeat: 0,
    invalidated: false,
    seats: [0, 1].map(seat => ({
      seat,
      name: seat === 0 ? 'Me' : 'Lena',
      user_id: null,
      avatar: { kind: 'none' },
      bot_level: null,
      placement: seat + 1,
      throw_position: null,
      stats: {},
      forfeited: false,
    })),
  }
  return {
    game: g,
    detail: {
      mode: 'bobs27',
      targets,
      visits,
      seats: [
        { place: 1, total: score, out },
        { place: 2, total: -2, out: 1 },
      ],
    },
  }
}

const all = (h: number) => TARGETS.map(() => h)

describe('bobs27Report', () => {
  it('nothing to show without games', () => {
    expect(bobs27Report([])).toEqual({
      games: 0,
      average: null,
      best: null,
      hits: 0,
      darts: 0,
      rounds: null,
      scores: [],
      doubles: [],
      bestDouble: null,
      weakestDouble: null,
      ends: { finished: 0, out: [1, 6, 11, 16].map((from, i) => ({ from, to: [5, 10, 15, 25][i], games: 0 })) },
      bestGame: null,
      insights: [],
    })
  })

  it("counts only the user's seat: average, best, doubles hit and games played to the end", () => {
    const one = game(all(1), { id: 'a' }) // 27 + 2·(1+…+20) + 50 = 497
    const two = game([0, 0, 0, 0], { id: 'b' }) // 7 after four rounds, never out
    const r = bobs27Report([two, one])
    expect(r.games).toBe(2)
    expect(r.best).toMatchObject({ score: 497, gameId: 'a' })
    expect(r.average).toBe(252)
    expect([r.hits, r.darts]).toEqual([21, 75])
    expect(r.rounds).toBe(21)
    expect(r.ends.finished).toBe(2)
    expect(r.scores.map(s => s.gameId)).toEqual(['a', 'b'])
  })

  it('sorts where games ended by the double the user went out on, the bull in the last band', () => {
    const outAt5 = game([0, 0, 0, 0, 0]) // 7 after D4, −3 on D5
    const missedBull = game([...all(1).slice(0, 20), 0]) // 447 − 50: still in
    const r = bobs27Report([outAt5, missedBull])
    expect(r.ends).toEqual({
      finished: 1,
      out: [
        { from: 1, to: 5, games: 1 },
        { from: 6, to: 10, games: 0 },
        { from: 11, to: 15, games: 0 },
        { from: 16, to: 25, games: 0 },
      ],
    })
  })

  it('keeps the best game round by round, and the rounds only when every game had the same', () => {
    const noBull = game(all(1).slice(0, 20), { targets: TARGETS.slice(0, 20), id: 'n' })
    const r = bobs27Report([noBull, game([1, 0], { id: 'w' })])
    expect(r.rounds).toBeNull()
    expect(r.bestGame?.score).toBe(447)
    expect(r.bestGame?.rounds[0]).toEqual({ target: 1, darts: 3, hits: 1, delta: 2 })
  })

  describe('Did you know?', () => {
    it('names the best double only when it has enough darts and beats the next', () => {
      // D2 hit three times in each of three games (9 darts, 100%); D1 once each (33%)
      const g = () => game([1, 3])
      const r = bobs27Report([g(), g(), g()])
      expect(r.insights[0]).toEqual({ lead: 'D2', text: 'is your best double: 100% of your darts hit it.' })
      // The chart colours the same doubles: D2 best, D1 weakest
      expect([r.bestDouble, r.weakestDouble]).toEqual([2, 1])
      // Two games: 6 darts at each double, too few
      expect(bobs27Report([g(), g()]).insights.find(i => i.text.includes('best double'))).toBeUndefined()
      // Level rates: no best
      expect(bobs27Report([game([1, 1]), game([1, 1]), game([1, 1])]).insights.find(i => i.text.includes('best double'))).toBeUndefined()
    })

    it('never names the bull as the best double, however well it went', () => {
      // Three games: every double hit once (33%), the bull three times (100%), D16 twice (67%)
      const g = () => game(TARGETS.map(t => (t === 25 ? 3 : t === 16 ? 2 : 1)))
      const r = bobs27Report([g(), g(), g()])
      expect(r.bestDouble).toBe(16)
      expect(r.insights[0].lead).toBe('D16')
    })

    it('gives the bull its line after two bull rounds', () => {
      const bull = (h: number) => game([...all(1).slice(0, 20), h])
      const line = { lead: '17%', text: 'of your darts hit the inner bull. Each one adds 50; a bull round without one takes 50 off.' }
      expect(bobs27Report([bull(1), bull(0)]).insights).toContainEqual(line)
      expect(bobs27Report([bull(1)]).insights.find(i => i.text.includes('inner bull'))).toBeUndefined()
    })

    it('names where the user went out most, only when it happened twice and more than anywhere else', () => {
      const out5 = () => game([0, 0, 0, 0, 0])
      expect(bobs27Report([out5(), out5(), game(all(1))]).insights).toContainEqual({
        lead: 'D5',
        text: 'is where you went out most: 2 of your 3 games.',
      })
      expect(bobs27Report([out5(), game(all(1))]).insights.find(i => i.text.includes('went out most'))).toBeUndefined()
    })

    it('compares the newer half of the games with the older, from three games a half', () => {
      const low = (at: string) => game([0, 0, 0, 1], { at }) // 27 − 2 − 4 − 6 + 8 = 23
      const high = (at: string) => game([0, 0, 0, 2], { at }) // 31
      const older = ['2026-12-01', '2026-12-02', '2026-12-03'].map(d => low(`${d}T20:00:00Z`))
      const newer = ['2026-12-04', '2026-12-05', '2026-12-06'].map(d => high(`${d}T20:00:00Z`))
      // The list comes newest first
      const r = bobs27Report([...newer].reverse().concat([...older].reverse()))
      expect(r.insights).toContainEqual({ lead: '+8', text: 'on your average score over your last 3 games, against the 3 before.' })
      expect(bobs27Report([...newer, ...older].slice(1)).insights.find(i => i.text.includes('average score'))).toBeUndefined()
    })
  })
})
