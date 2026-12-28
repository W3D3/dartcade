// Bomb Defusal: a bomb of coloured wires and one countdown. Each wire is cut, in order, by checking
// out its number within a visit, single out; its colour says how hard that is (shared/defuse.ts). Cut
// them all before the clock hits zero or the bomb goes off. Solo or co-op: one bomb and one clock, seats alternate by
// visit, and a cut, a bust or no outshot ends the visit. The clock is the server's time of each input
// (onClock), from the first dart. Issue #963.
import type {
  BoardEvent,
  CommittedVisit,
  ConfigFieldMeta,
  DefuseDetail,
  GameModule,
  MatchStats,
  Player,
  Point,
  SeatResult,
} from '../session/types.js'
import type { DefuseView } from '../session/views.js'
import { pointFor } from '../bots/accuracy.js'
import type { BullValue } from '../shared/checkout.js'
import { DARTS_PER_VISIT } from '../shared/darts.js'
import {
  DIFFICULTIES,
  PRESETS,
  deal,
  gaugeOf,
  finishable,
  routeFor,
  scoreDart,
  specOf,
  specProblem,
  type BombSpec,
  type Difficulty,
  type WireColour,
} from '../shared/defuse.js'
import { presetTimes } from './defusePresetTimes.js'
import { seededRng, type Rng } from '../session/rng.js'
import { validateOptions } from './configMeta.js'
import { row, values } from './matchStats.js'
import { nextTurn, upNext } from './turns.js'

export type DefuseConfig = {
  difficulty: Difficulty
  /** The bomb Custom deals; the presets ignore it. */
  custom: BombSpec
  /** A preset's time as the flags had it when the game started (prepareConfig), so a replay keeps it. */
  presetTimeS?: number
  penaltyS: 0 | 10 | 15 | 30
  bullValue: BullValue
}

export type DefuseWire = { colour: WireColour; number: number; cutAt: number | null; cutBy: number | null }

/** One go at a wire: the darts a seat threw at it in one visit, and how it ended ('noout': the darts
 *  left could no longer cut it). */
export type DefuseAttempt = { seat: number; wire: number; darts: number; result: 'cut' | 'none' | 'bust' | 'noout' }

export type DefuseDartResult = 'scored' | 'cut' | 'bust' | 'noout'

export type DefuseState = {
  cfg: DefuseConfig
  timeS: number
  wires: DefuseWire[]
  /** The first wire not yet cut; the wires' length once defused. */
  live: number
  /** What's left of the live wire in this visit; after a cut, the next wire's full number. */
  left: number
  order: number[]
  turn: number
  currentPlayer: number
  /** The open visit's darts: the wire each went at and what it did. */
  visit: { wire: number; points: number; result: DefuseDartResult }[]
  attempts: DefuseAttempt[]
  /** The latest input's server time (ms since the epoch). */
  now: number | null
  startedAt: number | null
  /** The start plus the time, minus every bust's penalty. */
  deadline: number | null
  endedAt: number | null
  outcome: 'defused' | 'boom' | null
  /** Where the bomb went off: the wire and what was left of it. */
  boom: { wire: number; left: number } | null
  phase: 'game' | 'finished'
}

const dartsIn = (s: DefuseState, wire: number) => s.visit.filter(d => d.wire === wire).length
/** The visit is over before its last dart: a cut, a bust or no outshot. */
function locked(s: DefuseState): boolean {
  const last = s.visit.at(-1)?.result
  return last === 'cut' || last === 'bust' || last === 'noout'
}
const bustsOf = (attempts: DefuseAttempt[]) => attempts.filter(a => a.result === 'bust').length

// The darts at the live wire this visit end as one attempt; one with no dart isn't one
function closeAttempt(s: DefuseState, result: DefuseAttempt['result']): DefuseAttempt[] {
  const darts = dartsIn(s, s.live)
  return darts === 0 && result === 'none' ? s.attempts : [...s.attempts, { seat: s.currentPlayer, wire: s.live, darts, result }]
}

// The bomb goes off at `at`. It finishes from the open visit (`s` with its darts so far): every dart
// thrown in time still counts, and the wire it went off on keeps what was left of it
const goOff = (s: DefuseState, at: number): DefuseState => ({
  ...s,
  attempts: locked(s) ? s.attempts : closeAttempt(s, 'none'),
  visit: [],
  endedAt: at,
  outcome: 'boom',
  boom: { wire: s.live, left: s.left },
  phase: 'finished',
})

function throwDart(s: DefuseState, dart: Parameters<typeof scoreDart>[1]): DefuseState {
  const now = s.now ?? 0
  const started: DefuseState = s.startedAt === null ? { ...s, startedAt: now, deadline: now + s.timeS * 1000 } : s
  const after = scoreDart(started.left, dart, started.cfg.bullValue)
  const points = after === 'bust' ? 0 : started.left - after
  const dartsLeft = DARTS_PER_VISIT - started.visit.length - 1
  const noOut = after !== 'bust' && after > 0 && dartsLeft > 0 && !finishable(after, started.cfg.bullValue, dartsLeft)
  const result: DefuseDartResult = after === 'bust' ? 'bust' : after === 0 ? 'cut' : noOut ? 'noout' : 'scored'
  const next: DefuseState = { ...started, visit: [...started.visit, { wire: started.live, points, result }] }

  if (after === 'bust') {
    const deadline = (next.deadline ?? now) - next.cfg.penaltyS * 1000
    const busted: DefuseState = {
      ...next,
      attempts: closeAttempt(next, 'bust'),
      left: next.wires[next.live].number,
      deadline,
    }
    return now >= deadline ? goOff(busted, now) : busted
  }
  // No penalty: the wire goes back to its number and the visit is over, as after a bust
  if (noOut) return { ...next, attempts: closeAttempt(next, 'noout'), left: next.wires[next.live].number }
  if (after > 0) return { ...next, left: after }

  const wires = next.wires.map((w, i) => (i === next.live ? { ...w, cutAt: now, cutBy: next.currentPlayer } : w))
  const live = next.live + 1
  const cut: DefuseState = { ...next, wires, attempts: closeAttempt(next, 'cut'), live }
  return live === wires.length
    ? { ...cut, left: 0, endedAt: now, outcome: 'defused', phase: 'finished' }
    : { ...cut, left: wires[live].number }
}

// The visit is over: the live wire goes back to its full number and the next seat throws
function finishVisit(s: DefuseState): DefuseState {
  if (s.phase === 'finished') return s
  const next = nextTurn(s.order, s.turn, () => true)
  const ended: DefuseState = {
    ...s,
    attempts: locked(s) ? s.attempts : closeAttempt(s, 'none'),
    left: s.wires[s.live].number,
    visit: [],
  }
  return next ? { ...ended, turn: next.turn, currentPlayer: next.seat } : ended
}

const timeLeftMs = (s: DefuseState): number | null =>
  s.outcome === null || s.deadline === null || s.endedAt === null ? null : Math.max(0, s.deadline - s.endedAt)

const elapsedMs = (s: DefuseState): number | null =>
  s.outcome === null || s.startedAt === null || s.endedAt === null ? null : s.endedAt - s.startedAt

const seatStats = (s: DefuseState, seat: number) => {
  const mine = s.attempts.filter(a => a.seat === seat)
  return {
    cuts: mine.filter(a => a.result === 'cut').length,
    busts: bustsOf(mine),
    darts: mine.reduce((n, a) => n + a.darts, 0),
  }
}

const MATCH_STATS_ROWS = [
  row('cuts', 'Wires cut', 'integer', 'higher'),
  row('darts', 'Darts', 'integer', 'lower', { compact: true }),
  row('busts', 'Busts', 'integer', 'lower'),
]

export const configMeta: Record<'difficulty' | 'penaltyS' | 'bullValue', ConfigFieldMeta> = {
  difficulty: {
    label: 'Difficulty',
    tooltip:
      'The colour of a wire says how hard its number is to cut in one visit: grey takes singles only, blue a double or a treble, yellow more. Easy: 5 grey wires. Normal: 3 grey and 3 blue up to 80, no treble needed. Medium: 2 grey and 4 blue. Hard: 2 grey, 4 blue and a yellow last. Extreme: 1 grey, 4 blue and 3 yellow, the last one yellow. Easy is for a 3-dart average of about 30, then 40, 50, 60 and 70. A minute a wire and 30 s more. Custom: your own bomb.',
    options: DIFFICULTIES.map(d => ({ value: d, label: d[0].toUpperCase() + d.slice(1) })),
  },
  penaltyS: {
    label: 'Bust penalty',
    tooltip: 'The seconds a bust (the wrong wire) takes off the clock.',
    options: [0, 10, 15, 30].map(v => ({ value: v, label: v === 0 ? 'None' : `${v} s` })),
  },
  bullValue: {
    label: 'Bull',
    tooltip: 'How the bull scores: the outer bull 25 and the bull 50, or both 50.',
    options: [
      { value: '25_50', label: '25/50' },
      { value: '50_50', label: '50/50' },
    ],
  },
}

export const defuseModule: GameModule<DefuseState, DefuseConfig, DefuseView, 'defuse', DefuseDetail> = {
  id: 'defuse',
  // 2: the presets deal a fixed mix of colours; 3: the view and detail carry elapsedMs; 4: blue is
  // master out, yellow double out, and a visit ends at no outshot; 5: a cut ends the visit; 6: every wire
  // single out, its colour the gauge's tier, five presets (each time a stored older game no longer replays
  // and is aborted by the rebuild)
  version: 6,
  // The last cut stops the clock and ends the game on that dart; it doesn't wait for Finish
  noFinishHold: true,
  defaultConfig: { difficulty: 'normal', custom: PRESETS.normal, penaltyS: 15, bullValue: '25_50' },
  configMeta,

  validate(cfg: DefuseConfig, players: Player[]): string | null {
    if (players.length < 1 || players.length > 4) return 'Bomb Defusal is for 1 to 4 players'
    return validateOptions(cfg, configMeta) ?? specProblem(specOf(cfg), cfg.bullValue)
  },

  // Always from the flag, over anything a client or a rematch brings along
  async prepareConfig(cfg) {
    if (cfg.difficulty === 'custom') return cfg
    return { ...cfg, presetTimeS: await presetTimes()[cfg.difficulty]() }
  },

  init(cfg: DefuseConfig, players: Player[], rng: Rng = seededRng(1)): DefuseState {
    const spec = specOf(cfg)
    const wires = deal(spec, cfg.bullValue, rng, gaugeOf(cfg.difficulty)).map(w => ({ ...w, cutAt: null, cutBy: null }))
    return {
      cfg,
      timeS: spec.timeS,
      wires,
      live: 0,
      left: wires[0].number,
      order: players.map((_, i) => i),
      turn: 0,
      currentPlayer: 0,
      visit: [],
      attempts: [],
      now: null,
      startedAt: null,
      deadline: null,
      endedAt: null,
      outcome: null,
      boom: null,
      phase: 'game',
    }
  },

  getCurrentPlayer: s => s.currentPlayer,

  // A correction folds the visit again with each dart's own time and takes none itself, so it never
  // gives time back. The deadline is the open visit's (`current`): a bust in it already counts, and
  // the bomb goes off from it, so its darts thrown in time stay
  onClock(s: DefuseState, now: number, current: DefuseState): DefuseState {
    if (current.outcome !== null || current.deadline === null || now < current.deadline) return { ...s, now }
    return goOff({ ...current, now }, current.deadline)
  },

  onBoardEvent(s: DefuseState, e: BoardEvent): { state: DefuseState } {
    if (s.phase === 'finished') return { state: s }
    switch (e.kind) {
      case 'visit.opened':
        return { state: { ...s, left: s.wires[s.live].number, visit: [] } }
      case 'dart.detected':
        if (locked(s) || s.visit.length >= DARTS_PER_VISIT) return { state: s }
        return { state: throwDart(s, e.data.dart) }
      case 'takeout.finished':
      case 'visit.cleared':
        return { state: finishVisit(s) }
      default:
        return { state: s }
    }
  },

  // The engine has read the time (onClock): the bomb went off then, or the screen was early
  onUserAction: s => ({ state: s }),

  view(s: DefuseState): DefuseView {
    const over = s.phase === 'finished'
    const darts = DARTS_PER_VISIT - s.visit.length
    return {
      cfg: { difficulty: s.cfg.difficulty, penaltyS: s.cfg.penaltyS, bullValue: s.cfg.bullValue, timeS: s.timeS },
      phase: s.phase,
      wires: s.wires.map((w, i) => ({
        colour: w.colour,
        number: w.number,
        cut: w.cutAt !== null,
        cutBy: w.cutBy,
        cutAt: w.cutAt === null || s.startedAt === null ? null : w.cutAt - s.startedAt,
        left: i === s.live && !over ? s.left : null,
        busts: bustsOf(s.attempts.filter(a => a.wire === i)),
      })),
      live: over && s.outcome === 'defused' ? null : s.live,
      route: over || locked(s) ? null : routeFor(s.left, darts, s.cfg.bullValue),
      visit: s.visit,
      startedAt: s.startedAt,
      deadline: s.deadline,
      serverNow: s.now,
      timeLeftMs: timeLeftMs(s),
      elapsedMs: elapsedMs(s),
      outcome: s.outcome,
      boom: s.boom,
      busts: bustsOf(s.attempts),
      darts: s.attempts.reduce((n, a) => n + a.darts, 0) + (locked(s) ? 0 : s.visit.length),
      order: s.order,
      currentPlayer: s.currentPlayer,
      nextPlayer: upNext(s, finishVisit),
      winner: over ? 0 : null,
      visitLocked: over || locked(s),
    }
  },

  // Aim along the live wire's route; with no cut left in this visit, take the darts out: a dart
  // more can only bust (the wire goes back to its number at the takeout anyway)
  botTarget(s: DefuseState, _seat: number, dartsThrown: number): Point | 'takeout' {
    if (s.phase === 'finished' || locked(s) || dartsThrown >= DARTS_PER_VISIT) return 'takeout'
    const route = routeFor(s.left, DARTS_PER_VISIT - dartsThrown, s.cfg.bullValue)
    return route ? pointFor(route[0]) : 'takeout'
  },

  throwOrder: s => [...s.order],

  // Co-op: every seat shares the result, so every seat places first; `victory` is the shared result
  summarize(s: DefuseState): SeatResult[] {
    const left = timeLeftMs(s)
    const best =
      s.outcome === 'defused' && s.cfg.difficulty !== 'custom' && left !== null ? { [`${s.cfg.difficulty}TimeLeftMs`]: left } : {}
    return s.order.map(seat => ({
      placement: 1,
      stats: {
        victory: s.outcome === 'defused' ? 1 : 0,
        wiresCut: s.live,
        wires: s.wires.length,
        timeLeftMs: left ?? 0,
        teamBusts: bustsOf(s.attempts),
        ...seatStats(s, seat),
        ...best,
      },
    }))
  },

  detail(_visits: CommittedVisit<DefuseState>[], final: DefuseState): DefuseDetail {
    return {
      mode: 'defuse',
      difficulty: final.cfg.difficulty,
      timeS: final.timeS,
      penaltyS: final.cfg.penaltyS,
      outcome: final.outcome,
      timeLeftMs: timeLeftMs(final),
      elapsedMs: elapsedMs(final),
      busts: bustsOf(final.attempts),
      boom: final.boom,
      wires: final.wires.map(w => ({
        colour: w.colour,
        number: w.number,
        cutBy: w.cutBy,
        cutAt: w.cutAt === null || final.startedAt === null ? null : w.cutAt - final.startedAt,
      })),
      attempts: final.attempts.map(a => ({ ...a })),
    }
  },

  matchStats(_visits: CommittedVisit<DefuseState>[], final: DefuseState): MatchStats {
    return { rows: MATCH_STATS_ROWS, seats: final.order.map(seat => ({ index: seat, values: values(seatStats(final, seat)) })) }
  },
}
