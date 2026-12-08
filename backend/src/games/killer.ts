// Killer: everyone owns a number, 1-20. Hitting your own number's ring (its double, classically)
// makes you a killer; a killer's every hit on another player's ring takes one of their lives. Lose
// them all and you're out; the last player standing wins. Numbers are dealt at random, or drawn by
// throwing for them (one dart at a time, a taken number or a miss throws again).
//
// Each dart resolves as it lands, in order: the dart that leaves one player standing ends the game
// at once, so two players can never go out together.
import type {
  BoardEvent,
  CommittedVisit,
  ConfigFieldMeta,
  GameModule,
  KillerDetail,
  MatchStats,
  Player,
  Point,
  SeatResult,
  UserAction,
} from '../session/types.js'
import type { KillerView } from '../session/views.js'
import type { Rng } from '../session/rng.js'
import { shuffle } from '../session/rng.js'
import { withBullOff } from '../session/withBullOff.js'
import { pointFor } from '../bots/accuracy.js'
import { hitsOn, type KillerOwnHit, type KillerRing } from '../shared/killer.js'
import { BOT_SPEED_OPTION, BULL_OFF_OPTION } from './commonOptions.js'
import { validateOptions } from './configMeta.js'
import { row, values } from './matchStats.js'
import { rankSeats } from './ranking.js'
import { nextTurn, upNext } from './turns.js'

const DARTS_PER_VISIT = 3
const NUMBERS = Array.from({ length: 20 }, (_, i) => i + 1)

export type KillerConfig = {
  lives: number
  numbers: 'random' | 'throw'
  ring: KillerRing
  hitsToKiller: number
  ownHit: KillerOwnHit
  bullOff: 'off' | 'wdc' | 'pdc'
  botSpeed: 'fast' | 'normal' | 'slow'
}

/** What one dart did. `hit` names the seat that lost lives: the thrower itself for its own ring. */
export type KillerEffect =
  | { kind: 'none' }
  | { kind: 'arm'; hits: number; killer: boolean }
  | { kind: 'hit'; seat: number; lives: number; out: boolean }
  | { kind: 'heal'; lives: number }

const NONE: KillerEffect = { kind: 'none' }

export type KillerDart = { number: number; multiplier: number; effect: KillerEffect }
export type KillerVisit = { seat: number; round: number; darts: KillerDart[] }
export type KillerDraw = { seat: number; number: number; multiplier: number; result: 'got' | 'taken' | 'miss' }

export type KillerState = {
  cfg: KillerConfig
  phase: 'draw' | 'game' | 'finished'
  /** Each seat's number; null until it is drawn. */
  numbers: (number | null)[]
  /** The numbers in a seeded order: random dealing and Shuffle the rest hand them out from it. */
  pool: number[]
  draws: KillerDraw[]
  lives: number[]
  /** Hits on their own ring so far; a seat is a killer once this reaches hitsToKiller. */
  armed: number[]
  /** 1-based final place of each seat that is out; null while it plays. */
  places: (number | null)[]
  order: number[]
  turn: number
  currentPlayer: number
  /** 1-based; a round ends when the turn passes the last seat still in. */
  round: number
  visits: KillerVisit[]
  /** The open visit's darts. */
  darts: KillerDart[]
  winner: number | null
}

const isKiller = (s: KillerState, seat: number) => s.armed[seat] >= s.cfg.hitsToKiller
const isIn = (s: KillerState, seat: number) => s.places[seat] === null
const inCount = (s: KillerState) => s.places.filter(p => p === null).length

/** 1-based placements: the winner, then whoever is still in (more lives first), then the order they went out. */
export function placementsOf(s: KillerState): number[] {
  return rankSeats(s.lives.length, s.winner, (a, b) => {
    const pa = s.places[a]
    const pb = s.places[b]
    if (pa === null && pb === null) return s.lives[b] - s.lives[a]
    if (pa === null) return -1
    if (pb === null) return 1
    return pa - pb
  })
}

// A seat loses `n` lives (no more than it has); out at zero, placed behind everyone still in. The
// last one left wins.
function loseLives(s: KillerState, seat: number, n: number): { s: KillerState; lost: number; out: boolean } {
  const lost = Math.min(n, s.lives[seat])
  const lives = s.lives.map((l, i) => (i === seat ? l - lost : l))
  if (lives[seat] > 0) return { s: { ...s, lives }, lost, out: false }
  const left = inCount(s) - 1
  const places = s.places.map((p, i) => (i === seat ? left + 1 : p))
  const next = { ...s, lives, places }
  if (left > 1) return { s: next, lost, out: true }
  return { s: { ...next, phase: 'finished', winner: places.findIndex(p => p === null) }, lost, out: true }
}

function effectOf(s: KillerState, seat: number, segment: { number: number; multiplier: number }): { s: KillerState; effect: KillerEffect } {
  const { ring } = s.cfg
  const own = hitsOn(segment, s.numbers[seat] ?? 0, ring)
  if (!isKiller(s, seat)) {
    if (own === 0) return { s, effect: NONE }
    const armed = s.armed.map((a, i) => (i === seat ? a + own : a))
    const next = { ...s, armed }
    return { s: next, effect: { kind: 'arm', hits: own, killer: isKiller(next, seat) } }
  }
  if (own > 0) {
    if (s.cfg.ownHit === 'nothing') return { s, effect: NONE }
    if (s.cfg.ownHit === 'heal') {
      const gained = Math.min(own, s.cfg.lives - s.lives[seat])
      return { s: { ...s, lives: s.lives.map((l, i) => (i === seat ? l + gained : l)) }, effect: { kind: 'heal', lives: gained } }
    }
    const r = loseLives(s, seat, own)
    return { s: r.s, effect: { kind: 'hit', seat, lives: r.lost, out: r.out } }
  }
  // Numbers are unique, so a dart is on at most one other seat's ring; a seat that is out takes nothing
  const hits = s.numbers.map((n, i) => (i === seat || n === null || !isIn(s, i) ? 0 : hitsOn(segment, n, ring)))
  const victim = hits.findIndex(h => h > 0)
  if (victim === -1) return { s, effect: NONE }
  const r = loseLives(s, victim, hits[victim])
  return { s: r.s, effect: { kind: 'hit', seat: victim, lives: r.lost, out: r.out } }
}

// The open visit is over once its thrower is out or the game is decided: its last darts do nothing.
const visitLocked = (s: KillerState) =>
  s.phase === 'finished' || (s.phase === 'draw' ? s.numbers[s.currentPlayer] !== null : !isIn(s, s.currentPlayer))

function gameDart(s: KillerState, segment: { number: number; multiplier: number }): KillerState {
  const r = visitLocked(s) ? { s, effect: NONE } : effectOf(s, s.currentPlayer, segment)
  const next = { ...r.s, darts: [...s.darts, { number: segment.number, multiplier: segment.multiplier, effect: r.effect }] }
  // The deciding visit is recorded now (the game is over, so the takeout does nothing); its darts stay
  // the open visit's, which the screen shows until Finish
  return next.phase === 'finished' && s.phase !== 'finished' ? { ...endVisit(next), darts: next.darts } : next
}

function endVisit(s: KillerState): KillerState {
  return { ...s, visits: [...s.visits, { seat: s.currentPlayer, round: s.round, darts: s.darts }], darts: [] }
}

function advance(s: KillerState): KillerState {
  if (s.phase === 'finished') return s
  const next = nextTurn(s.order, s.turn, seat => isIn(s, seat))
  if (!next) return s
  return { ...s, turn: next.turn, currentPlayer: next.seat, round: next.wrapped ? s.round + 1 : s.round }
}

const finishVisit = (s: KillerState): KillerState => (s.phase === 'game' ? advance(endVisit(s)) : s)

// Draw: the first dart on a free number is the thrower's; a taken number or a miss throws again.
function drawDart(s: KillerState, segment: { number: number; multiplier: number }): KillerState {
  const seat = s.currentPlayer
  if (s.numbers[seat] !== null) return s
  const { number, multiplier } = segment
  const onNumber = multiplier > 0 && NUMBERS.includes(number)
  const result = !onNumber ? 'miss' : s.numbers.includes(number) ? 'taken' : 'got'
  const numbers = result === 'got' ? s.numbers.map((n, i) => (i === seat ? number : n)) : s.numbers
  return { ...s, numbers, draws: [...s.draws, { seat, number, multiplier, result }] }
}

// After a draw visit the next seat without a number throws; the thrower again if it has none yet.
function drawTakeout(s: KillerState): KillerState {
  if (s.numbers[s.currentPlayer] === null) return s
  const next = nextTurn(s.order, s.turn, seat => s.numbers[seat] === null)
  return next ? { ...s, turn: next.turn, currentPlayer: next.seat } : s
}

// The seats without a number get the free ones, in the pool's seeded order.
function dealRest(s: KillerState): KillerState {
  const free = s.pool.filter(n => !s.numbers.includes(n))
  let k = 0
  return { ...s, numbers: s.numbers.map(n => n ?? free[k++]) }
}

const startPlay = (s: KillerState): KillerState => ({ ...s, phase: 'game', turn: 0, currentPlayer: s.order[0], round: 1, darts: [] })

// What a seat's own visits add up to; `darts` counts only the game's darts, not the draw.
function seatTotals(s: KillerState, seat: number) {
  let darts = 0
  let killerDarts: number | null = null
  let armingVisits = 0
  const taken = s.lives.map(() => 0)
  for (const v of s.visits) {
    if (v.seat !== seat) continue
    if (killerDarts === null) armingVisits++
    for (const d of v.darts) {
      darts++
      const e = d.effect
      if (e.kind === 'arm' && e.killer) killerDarts = darts
      if (e.kind === 'hit') taken[e.seat] += e.lives
    }
  }
  const livesTaken = taken.reduce((a, n, i) => (i === seat ? a : a + n), 0)
  return { darts, killerDarts, armingVisits: killerDarts === null ? null : armingVisits, ownLives: taken[seat], taken, livesTaken }
}

/** The visit (seat, round and dart) that took a seat's last life; null while it is in. */
function outBy(s: KillerState, seat: number) {
  for (const v of s.visits) {
    const dart = v.darts.find(d => d.effect.kind === 'hit' && d.effect.seat === seat && d.effect.out)
    if (dart) return { seat: v.seat, round: v.round, number: dart.number, multiplier: dart.multiplier }
  }
  return null
}

const MATCH_STATS_ROWS = [
  row('livesTaken', 'Lives taken', 'integer', 'higher'),
  row('livesLeft', 'Lives left', 'integer', 'higher', { compact: true }),
  row('killerDarts', 'Darts to become a killer', 'integer', 'lower', { compact: true }),
  row('ownLives', 'Lives lost to own number', 'integer', 'lower'),
]

export const configMeta: Record<keyof KillerConfig, ConfigFieldMeta> = {
  lives: { label: 'Lives', tooltip: 'Lives each player starts with, 1 to 5.' },
  numbers: {
    label: 'Numbers',
    tooltip: 'Dealt at random, or drawn before the game: each player throws one dart, other hand, and keeps the free number it hits.',
    options: [
      { value: 'random', label: 'Random' },
      { value: 'throw', label: 'Throw for it' },
    ],
  },
  ring: {
    label: 'Kill ring',
    tooltip: 'Which part of a number counts. On the whole segment a single is one hit, a double two and a treble three.',
    options: [
      { value: 'double', label: 'Doubles' },
      { value: 'treble', label: 'Trebles' },
      { value: 'segment', label: 'Whole segment' },
    ],
  },
  hitsToKiller: { label: 'Become a killer', tooltip: 'Hits on your own number it takes to become a killer, 1 to 3.' },
  ownHit: {
    label: 'Own number as a killer',
    tooltip: 'What a killer’s hit on their own number does: costs a life, nothing, or heals one (up to the starting lives).',
    options: [
      { value: 'lose', label: 'Lose a life' },
      { value: 'nothing', label: 'Nothing' },
      { value: 'heal', label: 'Heal' },
    ],
  },
  bullOff: BULL_OFF_OPTION,
  botSpeed: BOT_SPEED_OPTION,
}

const isInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n)

export const killerGame: GameModule<KillerState, KillerConfig, KillerView, 'killer', KillerDetail> = {
  id: 'killer',
  version: 1,
  defaultConfig: { lives: 3, numbers: 'random', ring: 'double', hitsToKiller: 1, ownHit: 'lose', bullOff: 'off', botSpeed: 'normal' },
  configMeta,

  validate(cfg: KillerConfig, players: Player[]): string | null {
    if (!isInt(cfg.lives) || cfg.lives < 1 || cfg.lives > 5) return 'Lives must be 1-5'
    if (!isInt(cfg.hitsToKiller) || cfg.hitsToKiller < 1 || cfg.hitsToKiller > 3) return 'Hits to become a killer must be 1-3'
    if (players.length < 2 || players.length > NUMBERS.length) return 'Killer needs 2-20 players'
    // The bull off is checked by withBullOff
    return validateOptions(cfg, configMeta, { skip: ['bullOff'] })
  },

  init(cfg: KillerConfig, players: Player[], rng?: Rng): KillerState {
    const pool = rng ? shuffle(NUMBERS, rng) : NUMBERS
    const s: KillerState = {
      cfg,
      phase: 'draw',
      numbers: players.map(() => null),
      pool,
      draws: [],
      lives: players.map(() => cfg.lives),
      armed: players.map(() => 0),
      places: players.map(() => null),
      order: players.map((_, i) => i),
      turn: 0,
      currentPlayer: 0,
      round: 1,
      visits: [],
      darts: [],
      winner: null,
    }
    return cfg.numbers === 'random' ? { ...dealRest(s), phase: 'game' } : s
  },

  getCurrentPlayer: s => s.currentPlayer,

  onBoardEvent(s: KillerState, e: BoardEvent): { state: KillerState } {
    if (s.phase === 'finished') return { state: s }
    switch (e.kind) {
      case 'visit.opened':
        return { state: { ...s, darts: [] } }
      case 'dart.detected':
        return { state: s.phase === 'draw' ? drawDart(s, e.data.dart.segment) : gameDart(s, e.data.dart.segment) }
      // A Reset ends the visit like a takeout
      case 'takeout.finished':
      case 'visit.cleared':
        return { state: s.phase === 'draw' ? drawTakeout(s) : finishVisit(s) }
      default:
        return { state: s }
    }
  },

  onUserAction(s: KillerState, a: UserAction): { state: KillerState } {
    if (s.phase !== 'draw') return { state: s }
    if (a.type === 'killer_shuffle') return { state: dealRest(s) }
    if (a.type === 'killer_start' && s.numbers.every(n => n !== null)) return { state: startPlay(s) }
    return { state: s }
  },

  view(s: KillerState): KillerView {
    const placements = placementsOf(s)
    const finished = s.phase === 'finished'
    return {
      config: {
        lives: s.cfg.lives,
        numbers: s.cfg.numbers,
        ring: s.cfg.ring,
        hitsToKiller: s.cfg.hitsToKiller,
        ownHit: s.cfg.ownHit,
        botSpeed: s.cfg.botSpeed,
      },
      phase: s.phase,
      round: s.round,
      currentPlayer: s.currentPlayer,
      nextPlayer: s.phase === 'game' ? upNext(s, finishVisit) : null,
      winner: s.winner,
      visitLocked: visitLocked(s),
      darts: s.darts,
      draws: s.draws,
      visits: s.visits,
      seats: s.lives.map((lives, i) => {
        const t = seatTotals(s, i)
        return {
          number: s.numbers[i],
          lives,
          armed: Math.min(s.armed[i], s.cfg.hitsToKiller),
          killer: isKiller(s, i),
          out: !isIn(s, i),
          place: finished ? placements[i] : s.places[i],
          livesTaken: t.livesTaken,
          taken: t.taken,
          killerDarts: t.killerDarts,
          armingVisits: t.armingVisits,
          outBy: outBy(s, i),
        }
      }),
    }
  },

  throwOrder: s => [...s.order],

  // Reads state directly rather than going through view(), like Cricket's botTarget.
  botTarget(s: KillerState, seat: number, dartsThrown: number): Point | 'takeout' | null {
    if (dartsThrown >= DARTS_PER_VISIT || visitLocked(s)) return 'takeout'
    if (s.phase === 'draw') return pointFor(`S${s.pool.find(n => !s.numbers.includes(n)) ?? 20}`)
    const prefix = s.cfg.ring === 'double' ? 'D' : 'T'
    if (!isKiller(s, seat)) return pointFor(`${prefix}${s.numbers[seat]}`)
    // The weakest player still in: fewest lives, then seat order
    const targets = s.places.flatMap((p, i) => (p === null && i !== seat ? [i] : []))
    const weakest = targets.reduce((a, b) => (s.lives[b] < s.lives[a] ? b : a))
    return pointFor(`${prefix}${s.numbers[weakest]}`)
  },

  summarize(s: KillerState): SeatResult[] {
    const placements = placementsOf(s)
    return s.lives.map((lives, i) => {
      const t = seatTotals(s, i)
      return {
        placement: placements[i],
        stats: values({
          livesTaken: t.livesTaken,
          livesLeft: lives,
          killer: isKiller(s, i) ? 1 : 0,
          killerDarts: t.killerDarts ?? undefined,
          ownLives: t.ownLives,
          dartsThrown: t.darts,
          visits: s.visits.filter(v => v.seat === i).length,
        }),
      }
    })
  },

  detail(_visits: CommittedVisit<KillerState>[], final: KillerState): KillerDetail {
    const placements = placementsOf(final)
    return {
      mode: 'killer',
      lives: final.cfg.lives,
      ring: final.cfg.ring,
      rounds: final.round,
      visits: final.visits,
      seats: final.lives.map((lives, i) => {
        const t = seatTotals(final, i)
        return {
          place: placements[i],
          number: final.numbers[i],
          lives,
          livesTaken: t.livesTaken,
          taken: t.taken,
          killerDarts: t.killerDarts,
          outBy: outBy(final, i),
        }
      }),
    }
  },

  matchStats(_visits: CommittedVisit<KillerState>[], final: KillerState): MatchStats {
    return {
      rows: MATCH_STATS_ROWS,
      seats: final.lives.map((lives, i) => {
        const t = seatTotals(final, i)
        return {
          index: i,
          values: values({ livesTaken: t.livesTaken, livesLeft: lives, killerDarts: t.killerDarts ?? undefined, ownLives: t.ownLives }),
        }
      }),
    }
  },
}

/** Killer with a bull off (off by default): what's registered in games/index.ts. A drawn game
 *  draws its numbers in the bull off's order. */
export const killerModule = withBullOff(killerGame, {
  applyStartOrder: (s, order) => ({ ...s, order, turn: 0, currentPlayer: order[0] }),
})
