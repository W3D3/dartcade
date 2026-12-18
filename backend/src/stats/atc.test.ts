import { describe, expect, it } from 'vitest'
import type { HistoryGame } from '../db/history.js'
import type { AtcDetail } from '../session/types.js'
import { atcReport, type AtcGame } from './atc.js'

type Dart = AtcDetail['visits'][number]['darts'][number]

const BED = { 0: 'Outside', 1: 'Single', 2: 'Double', 3: 'Triple' } as const
/** "S20", "D5", "BULL" (the 50), "M" (a miss). */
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

const FULL = [...Array.from({ length: 20 }, (_, i) => i + 1), 22]

/** Seat 0's game: the darts thrown at each target of `sequence` in turn, the last of each the hit
 *  unless the game ended there (`open`: the last target is still open). */
function game(perTarget: string[][], opts: { id?: string; finished?: string; sequence?: number[]; open?: boolean } = {}): AtcGame {
  const sequence = opts.sequence ?? FULL
  const steps = perTarget.map((darts, i) => ({ target: sequence[i], darts: darts.length, hit: !(opts.open && i === perTarget.length - 1) }))
  const all = perTarget.flat()
  const visits = Array.from({ length: Math.ceil(all.length / 3) }, (_, v) => ({
    visit: v,
    seat: 0,
    committedAt: '',
    darts: all.slice(v * 3, v * 3 + 3).map(dart),
    hits: 0,
    targetBefore: 0,
    targetAfter: 0,
  }))
  const g: HistoryGame = {
    id: opts.id ?? 'g',
    game_id: 'atc',
    config: {},
    rng_seed: 0,
    game_version: 2,
    created_at: new Date(opts.finished ?? '2026-12-10T20:00:00Z'),
    finished_at: new Date(opts.finished ?? '2026-12-10T20:00:00Z'),
    board: null,
    mySeat: 0,
    invalidated: false,
    seats: [],
  }
  return { game: g, detail: { mode: 'atc', sequence, visits, progress: [{ seat: 0, steps }] } }
}

/** A whole round, every target hit with its first dart but those in `extra` (target: misses before the hit). */
const round = (extra: Record<number, string[]> = {}) => FULL.map(t => [...(extra[t] ?? []), t === 22 ? 'BULL' : `S${t}`])

describe('atcReport', () => {
  it('counts a game all the way round as finished, with its darts', () => {
    const r = atcReport([game(round({ 3: ['M', 'M'] }), { id: 'best' }), game(round({ 3: ['M', 'M', 'M', 'M'] }), { id: 'worse' })])
    expect(r).toMatchObject({ games: 2, finished: 2, averageFinish: 24, bestFinish: { darts: 23, gameId: 'best' } })
    expect(r.bestGame.find(s => s.target === 3)).toEqual({ target: 3, darts: 3 })
    expect(r.bestGame.at(-1)).toEqual({ target: 25, darts: 1 })
  })

  it('leaves a game that ended part way round out of the finishes', () => {
    const r = atcReport([game([['S1'], ['M', 'M']], { open: true })])
    expect(r).toMatchObject({ games: 1, finished: 0, bestFinish: null, averageFinish: null, finishes: [], bestGame: [] })
    expect(r).toMatchObject({ darts: 3, hits: 1 })
  })

  it('averages the darts each target took when hit, both bull targets as the bull', () => {
    const r = atcReport([
      game([['M', 'S1']], { open: false, sequence: [1, 21] }),
      game([['S1'], ['M', 'M', 'S25']], { sequence: [1, 21] }),
      game(round({ 22: ['M'] })),
    ])
    expect(r.targets.find(t => t.target === 1)).toEqual({ target: 1, darts: 1.3, tries: 3 })
    expect(r.targets.find(t => t.target === 25)).toEqual({ target: 25, darts: 2.5, tries: 2 })
    expect(r.targets.find(t => t.target === 2)).toEqual({ target: 2, darts: 1, tries: 1 })
  })

  it('sorts the misses at a number into its two neighbours and the rest', () => {
    // Aiming at 20: 5 is anticlockwise, 1 clockwise
    const r = atcReport([game(round({ 20: ['S5', 'S5', 'S1', 'S12', 'M'] }))])
    expect(r.misses).toEqual({ left: 2, right: 1, other: 2 })
  })

  it('finds the longest run of targets hit with the first dart', () => {
    const r = atcReport([game(round({ 4: ['M'], 9: ['M'] }))])
    expect(r.streak).toEqual({ length: 12, from: 10, to: 25 })
  })

  describe('insights', () => {
    it('names the hardest and the easiest target once each has been hit three times', () => {
      // Every number but 20 takes two darts, the bull five
      const extra = Object.fromEntries(FULL.filter(t => t !== 20).map(t => [t, t === 22 ? ['M', 'M', 'M', 'M'] : ['M']]))
      const games = [1, 2, 3].map(i => game(round(extra), { id: `g${i}` }))
      const r = atcReport(games)
      expect(r.insights).toContainEqual({ lead: 'Bull', text: 'is your nemesis: 5 darts on average, more than double any other.' })
      expect(r.insights).toContainEqual({ lead: '20', text: 'is your easiest target: 1 dart.' })
      expect(atcReport(games.slice(0, 2)).insights.map(i => i.lead)).not.toContain('Bull')
    })

    it('says more than double only when the hardest takes more than twice the darts of every other target', () => {
      // The bull takes four darts, every other number two: exactly double
      const extra = Object.fromEntries(FULL.map(t => [t, t === 22 ? ['M', 'M', 'M'] : ['M']]))
      const r = atcReport([1, 2, 3].map(i => game(round(extra), { id: `g${i}` })))
      expect(r.insights).toContainEqual({ lead: 'Bull', text: 'is your nemesis: 4 darts on average.' })
    })

    it('compares the month’s first finish with its latest', () => {
      const r = atcReport([
        game(round(), { id: 'late', finished: '2026-12-12T20:00:00Z' }),
        game(round({ 5: ['M', 'M', 'M'] }), { id: 'early', finished: '2026-12-02T20:00:00Z' }),
        game(round({ 5: ['M'] }), { id: 'nov', finished: '2026-11-20T20:00:00Z' }),
      ])
      expect(r.insights).toContainEqual({ lead: '−3', text: 'darts from your first finish in December (24) to your latest (21).' })
    })
  })
})
