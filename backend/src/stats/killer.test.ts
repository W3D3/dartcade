import { describe, expect, it } from 'vitest'
import type { HistoryGame } from '../db/history.js'
import type { KillerDetail } from '../session/types.js'
import { killerReport, type KillerGame } from './killer.js'

type Seat = KillerDetail['seats'][number]
type Effect = KillerDetail['visits'][number]['darts'][number]['effect']

const seat = (over: Partial<Seat> = {}): Seat => ({
  place: 2,
  number: 5,
  lives: 0,
  livesTaken: 0,
  taken: [0, 0, 0],
  killerDarts: null,
  outBy: null,
  ...over,
})

/** The user's darts while arming: 'a' armed, 'k' armed and made them a killer, '-' did nothing. */
const arming = (darts: string): Effect[] =>
  darts.split('').map(c => (c === 'a' ? { kind: 'arm' } : c === 'k' ? { kind: 'arm', killer: true } : { kind: 'none' }))

/** A game with these seats, the user in seat 0, named Me, Lena, Max …; `darts` the user's darts in order. */
function game(seats: Seat[], darts: Effect[] = [], opts: { id?: string; ring?: KillerDetail['ring'] } = {}): KillerGame {
  const names = ['Me', 'Lena', 'Max', 'Anna']
  const g: HistoryGame = {
    id: opts.id ?? 'g',
    game_id: 'killer',
    config: {},
    rng_seed: 0,
    game_version: 1,
    created_at: new Date('2026-12-10T20:00:00Z'),
    finished_at: new Date('2026-12-10T20:00:00Z'),
    board: null,
    mySeat: 0,
    invalidated: false,
    seats: seats.map((s, i) => ({
      seat: i,
      name: names[i],
      user_id: null,
      avatar: { kind: 'none' },
      bot_level: null,
      placement: s.place,
      throw_position: null,
      stats: {},
      forfeited: false,
    })),
  }
  const visits = Array.from({ length: Math.ceil(darts.length / 3) }, (_, v) => ({
    seat: 0,
    round: v + 1,
    darts: darts.slice(v * 3, v * 3 + 3).map(effect => ({ number: 5, multiplier: 2, effect })),
  }))
  return { game: g, detail: { mode: 'killer', lives: 3, ring: opts.ring ?? 'double', rounds: visits.length, visits, seats } }
}

describe('killerReport', () => {
  it('counts wins over games with someone to beat, lives taken and lost to your own number', () => {
    const r = killerReport([
      game([seat({ place: 1, livesTaken: 4, taken: [1, 3, 0], killerDarts: 6 }), seat({ place: 2 })]),
      game([seat({ place: 2, livesTaken: 2, taken: [0, 2, 0], killerDarts: 3 }), seat({ place: 1 })]),
    ])
    expect(r).toMatchObject({ games: 2, wins: 1, contested: 2, livesTaken: 6, ownHits: 1, killerDarts: 4.5, fastestKiller: 3 })
  })

  it('counts the darts at the user’s own ring until they became a killer, and those that armed', () => {
    const r = killerReport([game([seat({ number: 7 }), seat()], arming('-a--ak---'))])
    expect(r.numbers).toEqual([{ label: 'D7', darts: 6, hits: 3, games: 1 }])
  })

  it('labels the number with the game’s ring', () => {
    expect(killerReport([game([seat({ number: 7 }), seat()], arming('a'), { ring: 'treble' })]).numbers[0].label).toBe('T7')
  })

  it('lists whose lives the user took, and what each took back, by name', () => {
    const r = killerReport([
      game([seat({ taken: [0, 3, 1] }), seat({ taken: [2, 0, 0] }), seat({ taken: [0, 0, 0] })]),
      game([seat({ taken: [0, 1, 0] }), seat({ taken: [1, 0, 0] }), seat({ taken: [0, 0, 0] })]),
    ])
    expect(r.victims).toEqual([
      { name: 'Lena', taken: 4, lost: 3 },
      { name: 'Max', taken: 1, lost: 0 },
    ])
  })

  it('sorts how games ended: out first only as the last of three or more', () => {
    const r = killerReport([
      game([seat({ place: 1 }), seat({ place: 2 })]),
      game([seat({ place: 2 }), seat({ place: 1 })]),
      game([seat({ place: 3 }), seat({ place: 1 }), seat({ place: 2 })]),
      game([seat({ place: 3 }), seat({ place: 1 }), seat({ place: 2 }), seat({ place: 4 })]),
    ])
    expect(r.ends).toEqual({ won: 1, second: 1, third: 1, outFirst: 1, other: 0 })
  })

  describe('insights', () => {
    it('names the best number once ten darts were thrown at it, and the fastest killer', () => {
      const r = killerReport([
        game([seat({ number: 3, killerDarts: 10 }), seat()], arming('aa-a-a-a-k'), { id: 'a' }),
        game([seat({ number: 7, killerDarts: 2 }), seat()], arming('-----a----'), { id: 'b' }),
      ])
      expect(r.insights).toContainEqual({
        lead: 'D3',
        text: 'is your best double: 60% of your darts hit it while you armed. Hope for 3 when the numbers are dealt.',
      })
      expect(r.insights).toContainEqual({ lead: '2', text: 'darts: your fastest killer.' })
    })

    it('names no best number when two tie', () => {
      const r = killerReport([
        game([seat({ number: 3 }), seat()], arming('aa--------'), { id: 'a' }),
        game([seat({ number: 7 }), seat()], arming('--aa------'), { id: 'b' }),
      ])
      expect(r.insights.map(i => i.lead)).not.toContain('D3')
      expect(r.insights.map(i => i.lead)).not.toContain('D7')
    })

    it('counts the lives lost to the user’s own ring and the games that cost', () => {
      const r = killerReport([
        game([seat({ taken: [2, 0, 0], outBy: { seat: 0, round: 4, number: 5, multiplier: 2 } }), seat()]),
        game([seat({ taken: [1, 0, 0] }), seat()]),
      ])
      expect(r.insights).toContainEqual({ lead: '3', text: 'lives lost to your own double as a killer. Your own dart ended one game.' })
    })
  })
})
