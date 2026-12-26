// Dart Soccer: two players or two teams. A bull (either) wins the ball; only the side with the ball
// scores, one goal per double (the bullseye too). It keeps the ball until the other side hits a bull.
// The first side to the goal target wins, on the dart that scores it.
import type {
  BoardEvent,
  CommittedVisit,
  ConfigFieldMeta,
  GameModule,
  MatchStats,
  Player,
  Point,
  SeatResult,
  SoccerDetail,
  SummaryContext,
} from '../session/types.js'
import type { SoccerView } from '../session/views.js'
import type { Rng } from '../session/rng.js'
import { withBullOff } from '../session/withBullOff.js'
import { BULL_OFF_OPTION } from './commonOptions.js'
import { DOUBLES, labelOf, outcomeOf, scoredDoubles, soccerStats, type SoccerDart, type SoccerTurn } from '../shared/soccer.js'
import { BULL, pointFor } from '../bots/accuracy.js'
import { DARTS_PER_VISIT } from '../shared/darts.js'
import { validateOptions } from './configMeta.js'
import { row, values } from './matchStats.js'
import { rankSeats } from './ranking.js'
import {
  FORMAT_OPTION,
  seatPlacements,
  startTeam,
  teamEntries,
  teamOfSeats,
  teamsApplyStartOrder,
  turnOrder,
  validateTwoTeams,
  type TeamsConfig,
} from './teams.js'
import { nextTurn, upNext } from './turns.js'

export type SoccerConfig = {
  goals: number
  /** A side scores each double (and the bullseye) once; a repeat is no goal. */
  unique: boolean
  bullOff: 'off' | 'wdc' | 'pdc'
} & TeamsConfig

export type SoccerState = {
  cfg: SoccerConfig
  /** The side (0 or 1) of every seat: the seat itself in singles, its team in a team game. */
  teamOf: number[]
  order: number[]
  turn: number
  currentPlayer: number
  /** The side holding the ball; null until the first bull. */
  ball: number | null
  goals: number[]
  turns: SoccerTurn[]
  /** The open turn: the ball when it began and its darts so far (already applied to `ball` and `goals`). */
  ballBefore: number | null
  darts: SoccerDart[]
  phase: 'game' | 'finished'
  /** The winning side. */
  winner: number | null
}

export const GOAL_TARGETS = [3, 5, 10, 20]

// The doubles a bot prefers, the top of the board first; the bullseye last, when it's the only one left
const BOT_DOUBLES = [20, 16, 8, 10, 12, 18, 14, 4, 6, 2, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19].map(n => `D${n}`).concat('D25')

const sideOf = (s: SoccerState) => s.teamOf[s.currentPlayer]

function endTurn(s: SoccerState): SoccerState {
  const turn: SoccerTurn = { seat: s.currentPlayer, side: sideOf(s), ballBefore: s.ballBefore, ballAfter: s.ball, darts: s.darts }
  return { ...s, turns: [...s.turns, turn], ballBefore: s.ball, darts: [] }
}

function advance(s: SoccerState): SoccerState {
  const next = nextTurn(s.order, s.turn, () => true)
  return next ? { ...s, turn: next.turn, currentPlayer: next.seat } : s
}

const turnsWithOpen = (s: SoccerState): SoccerTurn[] => (s.phase === 'finished' || s.darts.length === 0 ? s.turns : endTurn(s).turns)

const finishTurn = (s: SoccerState): SoccerState => (s.phase === 'finished' ? s : advance(endTurn(s)))

function throwDart(s: SoccerState, segment: { number: number; multiplier: number }): SoccerState {
  const side = sideOf(s)
  const scored = s.cfg.unique ? new Set(scoredDoubles(turnsWithOpen(s), side)) : undefined
  const outcome = outcomeOf(segment, s.ball === side, scored)
  const goals = [...s.goals]
  if (outcome === 'goal') goals[side]++
  const next: SoccerState = {
    ...s,
    ball: outcome === 'ball' ? side : s.ball,
    goals,
    darts: [...s.darts, { label: labelOf(segment), outcome }],
  }
  if (goals[side] < s.cfg.goals) return next
  // The deciding turn is recorded now: the game is over, so the takeout does nothing
  return { ...endTurn(next), darts: next.darts, phase: 'finished', winner: side }
}

/** 1-based placements per seat; a side's seats share its place, level sides share one. */
export function placementsOf(s: SoccerState): number[] {
  const sides = rankSeats(2, s.winner, (a, b) => s.goals[b] - s.goals[a])
  return seatPlacements(s.teamOf, sides)
}

const seatStats = (s: SoccerState, seat: number) => {
  const side = s.teamOf[seat]
  const own = soccerStats(s.turns, side, seat)
  const team = soccerStats(s.turns, side)
  return {
    goals: own.goals,
    teamGoals: s.goals[side],
    shots: own.shots,
    ballWins: own.ballWins,
    bullseyeGoals: own.bullseyeGoals,
    wasted: own.wasted,
    repeats: own.repeats,
    turnsWithBall: team.turnsWithBall,
    turns: team.turns,
    longestRun: team.longestRun,
  }
}

const MATCH_STATS_ROWS = [
  row('goals', 'Goals', 'integer', 'higher'),
  row('possession', 'Possession', 'ratio', 'higher', { value: 'turnsWithBall', of: 'turns' }),
  row('ballWins', 'Ball wins', 'integer', 'higher'),
  row('goalRate', 'Goal rate', 'ratio', 'higher', { value: 'goals', of: 'shots' }),
  row('shots', 'Shots at doubles', 'integer', 'higher', { compact: true }),
  row('bullseyeGoals', 'Bullseye goals', 'integer', 'higher', { compact: true }),
  row('longestRun', 'Longest goal run', 'integer', 'higher', { compact: true }),
  row('wasted', 'Doubles without the ball', 'integer', 'lower', { compact: true }),
  row('repeats', 'Doubles already scored', 'integer', 'lower', { compact: true }),
]

// `teams` and `teamStart` are set by the lobby, not the setup form
export const configMeta: Record<Exclude<keyof SoccerConfig, 'teams' | 'teamStart' | 'teamNames'>, ConfigFieldMeta> = {
  goals: {
    label: 'First to',
    tooltip: 'The goals a side needs to win. The game ends on the dart that scores the last one.',
    options: GOAL_TARGETS.map(n => ({ value: n, label: `${n}` })),
  },
  unique: {
    label: 'Require unique doubles',
    tooltip:
      'On: a side scores each double, and the bullseye, once; hitting it again with the ball is no goal. Off: every double scores every time.',
    options: [
      { value: true, label: 'On' },
      { value: false, label: 'Off' },
    ],
  },
  format: FORMAT_OPTION,
  bullOff: BULL_OFF_OPTION,
}

export const soccerGame: GameModule<SoccerState, SoccerConfig, SoccerView, 'soccer', SoccerDetail> = {
  id: 'soccer',
  version: 1,
  defaultConfig: { goals: 10, unique: true, format: 'singles', bullOff: 'wdc' },
  configMeta,
  teams: true,

  validate(cfg: SoccerConfig, players: Player[]) {
    if (cfg.format !== 'teams' && players.length !== 2) return 'Dart Soccer is for two players, or two teams'
    // Each goal takes a new double, so a side always has one left below this many goals
    if (cfg.unique && cfg.goals > DOUBLES.length) return `With unique doubles a side can score at most ${DOUBLES.length} goals`
    // The bull off is checked by withBullOff
    return validateTwoTeams(cfg, players) ?? validateOptions(cfg, configMeta, { skip: ['bullOff'] })
  },

  init(cfg: SoccerConfig, players: Player[], rng?: Rng): SoccerState {
    const teamOf = teamOfSeats(cfg, players.length)
    const order = turnOrder(teamOf, startTeam(cfg, rng))
    return {
      cfg,
      teamOf,
      order,
      turn: 0,
      currentPlayer: order[0],
      ball: null,
      goals: [0, 0],
      turns: [],
      ballBefore: null,
      darts: [],
      phase: 'game',
      winner: null,
    }
  },

  getCurrentPlayer: s => s.currentPlayer,

  teamsOf: s => s.teamOf,

  onBoardEvent(s: SoccerState, e: BoardEvent): { state: SoccerState } {
    if (s.phase === 'finished') return { state: s }
    switch (e.kind) {
      case 'visit.opened':
        return { state: { ...s, ballBefore: s.ball, darts: [] } }

      case 'dart.detected':
        return { state: s.darts.length >= DARTS_PER_VISIT ? s : throwDart(s, e.data.dart.segment) }

      // A Reset ends the visit like a takeout
      case 'takeout.finished':
      case 'visit.cleared':
        return { state: finishTurn(s) }

      default:
        return { state: s }
    }
  },

  onUserAction: s => ({ state: s }),

  view(s: SoccerState): SoccerView {
    const placements = placementsOf(s)
    const finished = s.phase === 'finished'
    const turns = turnsWithOpen(s)
    const view: SoccerView = {
      cfg: { goals: s.cfg.goals, unique: s.cfg.unique },
      phase: s.phase,
      currentPlayer: s.currentPlayer,
      nextPlayer: upNext(s, finishTurn),
      winner: s.winner === null ? null : s.teamOf.indexOf(s.winner),
      visitLocked: finished,
      ball: s.ball,
      teamOf: s.teamOf,
      goals: [...s.goals],
      darts: s.darts.map(d => ({ ...d })),
      turns: s.turns.map(t => ({ ...t, darts: t.darts.map(d => ({ ...d })) })),
      scored: [0, 1].map(side => scoredDoubles(turns, side)),
      sides: [0, 1].map(side => ({ ...soccerStats(turns, side), place: finished ? placements[s.teamOf.indexOf(side)] : null })),
    }
    if (s.cfg.format !== 'teams') return view
    return { ...view, teams: teamEntries(s.cfg, s.teamOf, t => ({ goals: s.goals[t] })) }
  },

  // Without the ball the bull wins it, an outer bull as well as the bullseye; with it a double the side may still score
  botTarget(s: SoccerState, seat: number, dartsThrown: number): Point | 'takeout' {
    if (dartsThrown >= DARTS_PER_VISIT || s.phase === 'finished') return 'takeout'
    const side = s.teamOf[seat]
    if (s.ball !== side) return BULL
    const scored = s.cfg.unique ? new Set(scoredDoubles(turnsWithOpen(s), side)) : new Set<string>()
    const aim = BOT_DOUBLES.find(d => !scored.has(d)) ?? 'D20'
    return aim === 'D25' ? BULL : pointFor(aim)
  },

  // Every seat once, in the order they first throw (`order` repeats seats for uneven teams)
  throwOrder: s => [...new Set(s.order)],

  summarize(s: SoccerState, ctx: SummaryContext): SeatResult[] {
    const placements = placementsOf(s)
    return s.teamOf.map((_, i) => ({
      placement: placements[i],
      stats: { ...seatStats(s, i), dartsThrown: ctx.totalDarts[i] ?? 0 },
    }))
  },

  detail(_visits: CommittedVisit<SoccerState>[], final: SoccerState): SoccerDetail {
    const placements = placementsOf(final)
    const detail: SoccerDetail = {
      mode: 'soccer',
      goals: final.cfg.goals,
      unique: final.cfg.unique,
      teamOf: final.teamOf,
      turns: final.turns.map(t => ({ ...t, darts: t.darts.map(d => ({ ...d })) })),
      sides: [0, 1].map(side => ({ place: placements[final.teamOf.indexOf(side)], goals: final.goals[side] })),
    }
    if (final.cfg.format !== 'teams') return detail
    return { ...detail, teams: teamEntries(final.cfg, final.teamOf) }
  },

  matchStats(_visits: CommittedVisit<SoccerState>[], final: SoccerState): MatchStats {
    return {
      rows: MATCH_STATS_ROWS,
      seats: final.teamOf.map((_, i) => ({ index: i, values: values(seatStats(final, i)) })),
    }
  },
}

/** Dart Soccer with a bull off (on by default: the classic rules start with one): what's registered in games/index.ts. */
export const soccerModule = withBullOff(soccerGame, { applyStartOrder: teamsApplyStartOrder })
