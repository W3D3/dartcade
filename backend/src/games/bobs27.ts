// Bob's 27 (Bob Anderson's doubles routine): start on 27, three darts at each double from D1 to D20,
// then the bull. Every hit adds the double; a round without a hit takes it away once. Below zero the
// player is out, unless the game keeps going. The highest score after the last round wins.
import type {
  BoardEvent,
  Bobs27Detail,
  CommittedVisit,
  ConfigFieldMeta,
  GameModule,
  MatchStats,
  Player,
  Point,
  SeatResult,
  SummaryContext,
} from '../session/types.js'
import type { Bobs27View } from '../session/views.js'
import { withBullOff } from '../session/withBullOff.js'
import { BULL_OFF_OPTION } from './commonOptions.js'
import { BULL, START_SCORE, isHit, targetsOf, valueOf } from '../shared/bobs27.js'
import { BULL as BULLSEYE, pointFor } from '../bots/accuracy.js'
import { DARTS_PER_VISIT } from '../shared/darts.js'
import { validateOptions } from './configMeta.js'
import { row, values } from './matchStats.js'
import { rankSeats } from './ranking.js'
import { nextTurn, upNext } from './turns.js'

export type Bobs27Config = {
  bull: boolean
  belowZero: 'out' | 'continue'
  bullOff: 'off' | 'wdc' | 'pdc'
}

/** A finished round of one seat; `score` is the seat's total after it. */
export type Bobs27Visit = { seat: number; round: number; target: number; darts: number; hits: number; delta: number; score: number }

/** `out`: the round the seat went below zero in; null while it plays (always, when the game keeps going). */
export type Bobs27Seat = { score: number; out: number | null }

export type Bobs27State = {
  cfg: Bobs27Config
  seats: Bobs27Seat[]
  visits: Bobs27Visit[]
  order: number[]
  turn: number
  currentPlayer: number
  /** 1-based. */
  round: number
  /** Hits and darts of the open visit; its hits already count in the seat's score. */
  hits: number
  darts: number
  phase: 'game' | 'finished'
  winner: number | null
}

// Seats that saw the game through first, by score; then the ones out, the later out the better.
const compareSeats = (a: Bobs27Seat, b: Bobs27Seat): number =>
  a.out === null && b.out === null ? b.score - a.score : a.out === null ? -1 : b.out === null ? 1 : b.out - a.out || b.score - a.score

/** 1-based placements; equal seats share a place. */
export function placementsOf(s: Bobs27State): number[] {
  return rankSeats(s.seats.length, s.winner, (a, b) => compareSeats(s.seats[a], s.seats[b]))
}

// The best seat, or none when the best two are level.
function winnerOf(seats: Bobs27Seat[]): number | null {
  const ranked = seats.map((_, i) => i).sort((a, b) => compareSeats(seats[a], seats[b]))
  return ranked.length > 1 && compareSeats(seats[ranked[0]], seats[ranked[1]]) === 0 ? null : ranked[0]
}

const targetOf = (s: Bobs27State) => targetsOf(s.cfg)[s.round - 1]

// The open visit becomes a Bobs27Visit: no hit takes the double off, and below zero the seat is out.
function endVisit(s: Bobs27State): Bobs27State {
  const target = targetOf(s)
  const delta = s.hits > 0 ? s.hits * valueOf(target) : -valueOf(target)
  const seat = s.seats[s.currentPlayer]
  const score = s.hits > 0 ? seat.score : seat.score - valueOf(target)
  const out = s.cfg.belowZero === 'out' && score < 0 ? s.round : null
  const visit: Bobs27Visit = { seat: s.currentPlayer, round: s.round, target, darts: s.darts, hits: s.hits, delta, score }
  return {
    ...s,
    seats: s.seats.map((t, i) => (i === s.currentPlayer ? { score, out } : t)),
    visits: [...s.visits, visit],
  }
}

// The next seat still in; past the last seat a new round, past the last round (or with nobody left) the end.
function advance(s: Bobs27State): Bobs27State {
  const next = nextTurn(s.order, s.turn, seat => s.seats[seat].out === null)
  const over = !next || (next.wrapped && s.round === targetsOf(s.cfg).length)
  if (over) return { ...s, hits: 0, darts: 0, phase: 'finished', winner: winnerOf(s.seats) }
  return { ...s, turn: next.turn, currentPlayer: next.seat, round: next.wrapped ? s.round + 1 : s.round, hits: 0, darts: 0 }
}

const finishVisit = (s: Bobs27State): Bobs27State => advance(endVisit(s))

const visitsOf = (s: Bobs27State, seat: number) => s.visits.filter(v => v.seat === seat)

const seatStats = (s: Bobs27State, seat: number) => {
  const mine = visitsOf(s, seat)
  return {
    total: s.seats[seat].score,
    hits: mine.reduce((n, v) => n + v.hits, 0),
    darts: mine.reduce((n, v) => n + v.darts, 0),
    misses: mine.filter(v => v.hits === 0).length,
    rounds: mine.length,
  }
}

const MATCH_STATS_ROWS = [
  row('total', 'Score', 'integer', 'higher'),
  row('hitRate', 'Doubles hit', 'ratio', 'higher', { value: 'hits', of: 'darts' }),
  row('misses', 'Rounds without a hit', 'integer', 'lower', { compact: true }),
  row('rounds', 'Rounds played', 'integer', 'higher', { compact: true }),
]

export const configMeta: Record<keyof Bobs27Config, ConfigFieldMeta> = {
  bull: {
    label: 'Bull round',
    tooltip: 'After D20, one more round on the bull: each inner bull adds 50, no inner bull takes 50 off. Off, the game ends after D20.',
    options: [
      { value: true, label: 'On' },
      { value: false, label: 'Off' },
    ],
  },
  belowZero: {
    label: 'Below zero',
    tooltip: 'A player whose score drops below zero is out (the classic rule), or keeps going with a negative score.',
    options: [
      { value: 'out', label: 'Out' },
      { value: 'continue', label: 'Keep going' },
    ],
  },
  bullOff: BULL_OFF_OPTION,
}

export const bobs27Game: GameModule<Bobs27State, Bobs27Config, Bobs27View, 'bobs27', Bobs27Detail> = {
  id: 'bobs27',
  version: 1,
  scoreBased: true,
  defaultConfig: { bull: true, belowZero: 'out', bullOff: 'off' },
  configMeta,

  // The bull off is checked by withBullOff
  validate: (cfg: Bobs27Config) => validateOptions(cfg, configMeta, { skip: ['bullOff'] }),

  init(cfg: Bobs27Config, players: Player[]): Bobs27State {
    return {
      cfg,
      seats: players.map(() => ({ score: START_SCORE, out: null })),
      visits: [],
      order: players.map((_, i) => i),
      turn: 0,
      currentPlayer: 0,
      round: 1,
      hits: 0,
      darts: 0,
      phase: 'game',
      winner: null,
    }
  },

  getCurrentPlayer: s => s.currentPlayer,

  onBoardEvent(s: Bobs27State, e: BoardEvent): { state: Bobs27State } {
    if (s.phase === 'finished') return { state: s }
    switch (e.kind) {
      case 'visit.opened':
        return { state: { ...s, hits: 0, darts: 0 } }

      case 'dart.detected': {
        if (s.darts >= DARTS_PER_VISIT) return { state: s }
        const hit = isHit(e.data.dart, targetOf(s))
        const add = hit ? valueOf(targetOf(s)) : 0
        const seats = s.seats.map((t, i) => (i === s.currentPlayer ? { ...t, score: t.score + add } : t))
        return { state: { ...s, seats, hits: s.hits + (hit ? 1 : 0), darts: s.darts + 1 } }
      }

      // A Reset ends the visit like a takeout
      case 'takeout.finished':
      case 'visit.cleared':
        return { state: finishVisit(s) }

      default:
        return { state: s }
    }
  },

  onUserAction: s => ({ state: s }),

  view(s: Bobs27State): Bobs27View {
    const placements = placementsOf(s)
    const finished = s.phase === 'finished'
    return {
      cfg: { bull: s.cfg.bull, belowZero: s.cfg.belowZero },
      phase: s.phase,
      round: s.round,
      targets: targetsOf(s.cfg),
      currentPlayer: s.currentPlayer,
      nextPlayer: upNext(s, finishVisit),
      winner: s.winner,
      hits: s.hits,
      seats: s.seats.map((seat, i) => ({
        score: seat.score,
        out: seat.out,
        place: finished ? placements[i] : null,
        visits: visitsOf(s, i).map(v => ({ round: v.round, darts: v.darts, hits: v.hits, delta: v.delta })),
      })),
    }
  },

  botTarget(s: Bobs27State, _seat: number, dartsThrown: number): Point | 'takeout' {
    if (dartsThrown >= DARTS_PER_VISIT || s.phase === 'finished') return 'takeout'
    const target = targetOf(s)
    return target === BULL ? BULLSEYE : pointFor(`D${target}`)
  },

  throwOrder: s => [...s.order],

  summarize(s: Bobs27State, ctx: SummaryContext): SeatResult[] {
    const placements = placementsOf(s)
    return s.seats.map((seat, i) => ({
      placement: placements[i],
      stats: { ...seatStats(s, i), out: seat.out === null ? 0 : 1, dartsThrown: ctx.totalDarts[i] ?? 0 },
    }))
  },

  detail(_visits: CommittedVisit<Bobs27State>[], final: Bobs27State): Bobs27Detail {
    const placements = placementsOf(final)
    return {
      mode: 'bobs27',
      targets: targetsOf(final.cfg),
      visits: final.visits.map(v => ({ ...v })),
      seats: final.seats.map((seat, i) => ({ place: placements[i], total: seat.score, out: seat.out })),
    }
  },

  matchStats(_visits: CommittedVisit<Bobs27State>[], final: Bobs27State): MatchStats {
    return {
      rows: MATCH_STATS_ROWS,
      seats: final.seats.map((_, i) => ({ index: i, values: values(seatStats(final, i)) })),
    }
  },
}

/** Bob's 27 with a bull off (off by default): what's registered in games/index.ts. */
export const bobs27Module = withBullOff(bobs27Game, {
  applyStartOrder: (s, order) => ({ ...s, order, turn: 0, currentPlayer: order[0] }),
})
