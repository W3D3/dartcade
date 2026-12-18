import { describe, expect, it } from 'vitest'
import type { HistoryGame } from '../db/history.js'
import type { CricketDetail } from '../session/types.js'
import { cricketReport, type CricketGame } from './cricket.js'

type Leg = CricketDetail['legs'][number]
type Dart = Leg['visits'][number]['darts'][number]

const TARGETS = [20, 19, 18, 17, 16, 15, 25]
const BED = { 0: 'Outside', 1: 'Single', 2: 'Double', 3: 'Triple' } as const

/** "T20", "S19", "D25", "BULL" (the 50), "M" (a miss). */
function dart(label: string): Dart {
  const m = /^([SDT])(\d+)$/.exec(label)
  const multiplier = label === 'BULL' ? 2 : m ? ({ S: 1, D: 2, T: 3 } as const)[m[1] as 'S' | 'D' | 'T'] : 0
  const number = label === 'BULL' ? 50 : m ? Number(m[2]) : 0
  return {
    index: 0,
    segment: { name: label, number, multiplier, bed: BED[multiplier] },
    coords: null,
    source: 'manual',
    corrected: false,
    thrownAt: '',
  }
}

const marksOf = (labels: string[]) =>
  labels.map(dart).reduce((a, d) => a + (d.segment.number === 50 ? 2 : TARGETS.includes(d.segment.number) ? d.segment.multiplier : 0), 0)

/** A leg of visits as [seat, darts]; `winner` a seat, `points` per side. */
/** A leg of visits as [seat, darts, points the visit scored]; `winner` a seat, `points` per side at the end. */
function leg(visits: [number, string[], number?][], winner: number | null = 0, points: number[] = [0, 0]): Leg {
  return {
    leg: 0,
    starter: visits[0][0],
    winner,
    marks: [],
    points,
    visits: visits.map(([seat, labels, scored = 0], i) => ({
      visit: i,
      seat,
      committedAt: '',
      darts: labels.map(dart),
      marks: marksOf(labels),
      points: scored,
    })),
  }
}

function game(
  legs: Leg[],
  opts: { id?: string; finished?: string; mySeat?: number; places?: number[]; mode?: string; teams?: number[][]; forfeit?: boolean } = {},
): CricketGame {
  const places = opts.places ?? [1, 2]
  const g: HistoryGame = {
    id: opts.id ?? 'g1',
    game_id: 'cricket',
    config: { mode: opts.mode ?? 'standard' },
    rng_seed: 0,
    game_version: 1,
    created_at: new Date(opts.finished ?? '2026-12-10T20:00:00Z'),
    finished_at: new Date(opts.finished ?? '2026-12-10T20:00:00Z'),
    board: null,
    mySeat: opts.mySeat ?? 0,
    invalidated: false,
    seats: places.map((placement, seat) => ({
      seat,
      name: `P${seat}`,
      user_id: null,
      avatar: null as never,
      bot_level: null,
      placement,
      throw_position: null,
      stats: {},
      forfeited: opts.forfeit === true && seat === 1,
    })),
  }
  const teams = opts.teams?.map((seats, i) => ({ id: `t${i}`, name: `Team ${i}`, seats })) as CricketDetail['teams']
  return { game: g, detail: { mode: 'cricket', targets: TARGETS, legs, ...(teams ? { teams } : {}) } }
}

describe('cricketReport', () => {
  it('counts only the user’s own visits for marks per round, the rounds chart and 5+ rounds', () => {
    const r = cricketReport([
      game([
        leg([
          [0, ['T20', 'T19', 'M']],
          [1, ['T20', 'T20', 'T20']],
          [0, ['S18', 'M', 'M']],
        ]),
      ]),
    ])
    expect(r.mpr).toBe(3.5)
    expect(r.fivePlus).toBe(1)
    expect(r.rounds[6]).toBe(1)
    expect(r.rounds[1]).toBe(1)
    expect(r.rounds[9]).toBe(0)
  })

  it('counts the bull’s 50 as two marks on the bull and a miss as no dart on a number', () => {
    const r = cricketReport([game([leg([[0, ['BULL', 'S25', 'M']]])])])
    expect(r.numbers.find(n => n.target === 25)).toEqual({ target: 25, darts: 2, marks: 3 })
    expect(r.numbers.reduce((a, n) => a + n.darts, 0)).toBe(2)
  })

  it('gives the round the user’s side closed each number in, averaged over the legs it did', () => {
    const r = cricketReport([
      game([
        leg([
          [0, ['T20', 'M', 'M']],
          [1, ['T19', 'M', 'M']],
        ]),
        leg([
          [0, ['S20', 'M', 'M']],
          [1, ['M', 'M', 'M']],
          [0, ['D20', 'M', 'M']],
        ]),
      ]),
    ])
    expect(r.closes.find(c => c.target === 20)).toEqual({ target: 20, round: 1.5, legs: 2 })
    expect(r.closes.find(c => c.target === 19)).toEqual({ target: 19, round: null, legs: 0 })
  })

  it('lets a teammate’s darts close a number for the side, but keeps the darts chart to the user’s own', () => {
    const r = cricketReport([
      game(
        [
          leg(
            [
              [0, ['S20', 'M', 'M']],
              [1, ['M', 'M', 'M']],
              [2, ['D20', 'M', 'M']],
            ],
            0,
          ),
        ],
        {
          places: [1, 2, 1, 2],
          teams: [
            [0, 2],
            [1, 3],
          ],
        },
      ),
    ])
    expect(r.closes.find(c => c.target === 20)?.round).toBe(2)
    expect(r.numbers.find(n => n.target === 20)).toEqual({ target: 20, darts: 1, marks: 1 })
  })

  it('counts wins over games with someone to beat, and finds the best leg', () => {
    const r = cricketReport([
      game([leg([[0, ['T20', 'T19', 'T18']]])], { id: 'a', places: [1, 2] }),
      game([leg([[0, ['S20', 'M', 'M']]])], { id: 'b', places: [2, 1] }),
      game([leg([[0, ['S20', 'S20', 'M']]])], { id: 'solo', places: [1] }),
    ])
    expect(r).toMatchObject({ games: 3, wins: 1, contested: 2 })
    expect(r.bestLeg).toMatchObject({ mpr: 9, gameId: 'a' })
  })

  it('keeps the last 12 legs, oldest first', () => {
    const games = Array.from({ length: 14 }, (_, i) =>
      game([leg([[0, [i % 2 ? 'S20' : 'M', 'M', 'M']]])], { id: `g${i}`, finished: new Date(Date.UTC(2026, 11, 14 - i)).toISOString() }),
    )
    const r = cricketReport(games)
    expect(r.legs).toHaveLength(12)
    expect(r.legs[0].gameId).toBe('g11')
    expect(r.legs.at(-1)?.gameId).toBe('g0')
  })

  describe('insights', () => {
    // Three legs: the user closes 20 in round 1, the opponent in round 2; the bull stays the user's last
    const legs = () =>
      Array.from({ length: 3 }, () =>
        leg(
          [
            [0, ['T20', 'T19', 'T18']],
            [1, ['S20', 'M', 'M']],
            [0, ['T17', 'T16', 'T15']],
            [1, ['D20', 'M', 'M']],
            [0, ['S25', 'M', 'M']],
          ],
          1,
          [0, 0],
        ),
      )

    it('names the number the user closes last most often, and the one they close before their opponents', () => {
      const r = cricketReport([game(legs())])
      expect(r.insights).toContainEqual({ lead: 'Bull', text: 'is where your legs drag on: you close it last in 3 of 3 legs.' })
      expect(r.insights).toContainEqual({ lead: '20', text: 'closes in round 1 on average. Your opponents need 2.' })
    })

    it('says nothing about a number before three legs show it', () => {
      const r = cricketReport([game(legs().slice(0, 2))])
      expect(r.insights.map(i => i.lead)).not.toContain('Bull')
      expect(r.insights.map(i => i.lead)).not.toContain('20')
    })

    it('calls the latest month the best of the period only when it beats every other month', () => {
      const visits = (labels: string[]) => leg(Array.from({ length: 10 }, (): [number, string[]] => [0, labels]))
      const months = (oct: string[]) =>
        cricketReport([
          game([visits(['T20', 'S19', 'M'])], { id: 'dec', finished: '2026-12-05T20:00:00Z' }),
          game([visits(['S20', 'S19', 'M'])], { id: 'nov', finished: '2026-11-05T20:00:00Z' }),
          game([visits(oct)], { id: 'oct', finished: '2026-10-05T20:00:00Z' }),
        ]).insights.find(i => i.text.startsWith('MPR'))
      expect(months(['S20', 'M', 'M'])?.text).toBe('MPR in December against November. Your best month of the period.')
      // October as good as December: no best month
      expect(months(['T20', 'S19', 'M'])?.text).toBe('MPR in December against November.')
    })

    describe('leading on points and losing the leg', () => {
      const LINE = "you led on points going into a leg's last visit, with a number still open, and lost the leg."
      const ahead = (r: ReturnType<typeof cricketReport>) => r.insights.find(i => i.text === LINE)
      // The user scores 40 on the 20s; the opponent, still behind, wins with their last visit
      const ledThenLost = () =>
        leg(
          [
            [0, ['T20', 'T20', 'S20'], 40],
            [1, ['T19', 'T18', 'M'], 0],
            [0, ['M', 'M', 'M'], 0],
            [1, ['T17', 'T16', 'T15'], 0],
            [0, ['M', 'M', 'M'], 0],
            [1, ['BULL', 'S25', 'T20'], 60],
          ],
          1,
          [40, 60],
        )

      it('counts a leg the user led going into its last visit, a number still open, and lost', () => {
        expect(ahead(cricketReport([game([ledThenLost()])]))).toEqual({ lead: '1×', text: LINE })
      })

      it('leaves out a leg the user never led', () => {
        const behind = leg(
          [
            [1, ['T20', 'T20', 'M'], 60],
            [0, ['T19', 'M', 'M'], 0],
            [1, ['T19', 'T18', 'T17'], 0],
          ],
          1,
          [0, 60],
        )
        expect(ahead(cricketReport([game([behind])]))).toBeUndefined()
      })

      it('leaves out a lead lost before the last visit', () => {
        const overtaken = leg(
          [
            [0, ['T20', 'T20', 'S20'], 40],
            [1, ['T19', 'T19', 'T19'], 57],
            [0, ['M', 'M', 'M'], 0],
            [1, ['T18', 'T17', 'T16'], 0],
          ],
          1,
          [40, 57],
        )
        expect(ahead(cricketReport([game([overtaken])]))).toBeUndefined()
      })

      it('leaves out cut-throat Cricket and a game decided by a forfeit', () => {
        expect(ahead(cricketReport([game([ledThenLost()], { mode: 'cutthroat' })]))).toBeUndefined()
        expect(ahead(cricketReport([game([ledThenLost()], { forfeit: true })]))).toBeUndefined()
      })
    })

    it('compares the latest month’s marks per round with the month before', () => {
      const visits = (labels: string[]) => leg(Array.from({ length: 10 }, (): [number, string[]] => [0, labels]))
      const r = cricketReport([
        game([visits(['T20', 'S19', 'M'])], { id: 'dec', finished: '2026-12-05T20:00:00Z' }),
        game([visits(['S20', 'S19', 'M'])], { id: 'nov', finished: '2026-11-05T20:00:00Z' }),
      ])
      expect(r.insights).toContainEqual({ lead: '+2', text: 'MPR in December against November.' })
    })
  })
})
