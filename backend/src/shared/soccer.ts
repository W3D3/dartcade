// Dart Soccer's rules, shared by the game and the SPA: a bull wins the ball, a double with the ball is a goal.
import { isInnerBull } from './board.js'

/**
 * What one dart did. `ball`: won the ball (a bull without it). `goal`: a double, or the bullseye,
 * with the ball. `repeat`: with the ball, a double the side already scored on, when doubles must be
 * unique. `wasted`: a double without the ball. `none`: nothing.
 */
export type SoccerOutcome = 'ball' | 'goal' | 'repeat' | 'wasted' | 'none'

/** The 21 doubles: D1 to D20 and the bullseye (D25), which the rules count among the doubles. */
export const DOUBLES: readonly string[] = [...Array.from({ length: 20 }, (_, i) => `D${i + 1}`), 'D25']

export type SoccerDart = { label: string; outcome: SoccerOutcome }

/** A finished turn. `side` is the thrower's side; `ballBefore`/`ballAfter` the side holding the ball (null: nobody yet). */
export type SoccerTurn = { seat: number; side: number; ballBefore: number | null; ballAfter: number | null; darts: SoccerDart[] }

type Segment = { number: number; multiplier: number }

const isBull = (s: Segment) => s.multiplier > 0 && (s.number === 25 || s.number === 50)

/** The dart's label: S20, D16, T5, S25 (the bull), D25 (the bullseye), Miss. */
export function labelOf(s: Segment): string {
  if (s.multiplier === 0) return 'Miss'
  if (isInnerBull(s)) return 'D25'
  return `${'SDT'[s.multiplier - 1]}${s.number}`
}

/**
 * What a dart does for a side that has the ball or not. The bullseye wins the ball first; with the
 * ball it's a goal, unless `scored` (unique doubles: the doubles the side already scored on) has it.
 */
export function outcomeOf(s: Segment, hasBall: boolean, scored?: ReadonlySet<string>): SoccerOutcome {
  const double = s.multiplier === 2 || isInnerBull(s)
  if (hasBall) return double ? (scored?.has(labelOf(s)) ? 'repeat' : 'goal') : 'none'
  if (isBull(s)) return 'ball'
  return double ? 'wasted' : 'none'
}

/** Each dart of a turn with whether the thrower's side had the ball when it landed. */
export function dartsWithBall(t: SoccerTurn): { dart: SoccerDart; withBall: boolean }[] {
  let ball = t.ballBefore
  return t.darts.map(dart => {
    const withBall = ball === t.side
    if (dart.outcome === 'ball') ball = t.side
    return { dart, withBall }
  })
}

/** For each dart of the open visit, whether its thrower's side had the ball when it landed; `ballNow` is whether it has it after the last one. */
export function heldBall(outcomes: readonly SoccerOutcome[], ballNow: boolean): boolean[] {
  // A bull wins the ball only from a side without it, so every dart before the first one was thrown without
  const won = outcomes.indexOf('ball')
  return outcomes.map((_, i) => (won < 0 ? ballNow : i > won))
}

export type SoccerStats = {
  goals: number
  /** Darts thrown with the ball: shots at the doubles. */
  shots: number
  ballWins: number
  bullseyeWins: number
  bullseyeGoals: number
  /** Doubles hit without the ball. */
  wasted: number
  /** Doubles hit with the ball that the side had already scored on (unique doubles). */
  repeats: number
  /** Turns of every side that ended with this side holding the ball, and all turns. */
  turnsWithBall: number
  turns: number
  /** Most goals in a row before the other side scored. */
  longestRun: number
  /** The double that scored most often, with its count; null without a goal. */
  topDouble: { label: string; goals: number } | null
}

/** One side's stats over the turns; `seat` narrows the dart counts to one player (possession stays the side's). */
export function soccerStats(turns: SoccerTurn[], side: number, seat?: number): SoccerStats {
  const own = turns.filter(t => t.side === side && (seat === undefined || t.seat === seat))
  const darts = own.flatMap(dartsWithBall)
  const goals = darts.filter(d => d.dart.outcome === 'goal')
  const wins = darts.filter(d => d.dart.outcome === 'ball')
  const byDouble = new Map<string, number>()
  for (const g of goals) byDouble.set(g.dart.label, (byDouble.get(g.dart.label) ?? 0) + 1)
  const top = [...byDouble].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).at(0)
  return {
    goals: goals.length,
    shots: darts.filter(d => d.withBall).length,
    ballWins: wins.length,
    bullseyeWins: wins.filter(d => d.dart.label === 'D25').length,
    bullseyeGoals: goals.filter(d => d.dart.label === 'D25').length,
    wasted: darts.filter(d => d.dart.outcome === 'wasted').length,
    repeats: darts.filter(d => d.dart.outcome === 'repeat').length,
    turnsWithBall: turns.filter(t => t.ballAfter === side).length,
    turns: turns.length,
    longestRun: longestRun(goalsOf(turns), side)?.length ?? 0,
    topDouble: top ? { label: top[0], goals: top[1] } : null,
  }
}

export type SoccerGoal = { turn: number; side: number; seat: number; label: string; score: [number, number] }

/** Every goal in order, with the turn (1-based) it came in and the score after it. */
export function goalsOf(turns: readonly SoccerTurn[]): SoccerGoal[] {
  const score: [number, number] = [0, 0]
  return turns.flatMap((t, i) =>
    t.darts
      .filter(d => d.outcome === 'goal')
      .map(d => {
        score[t.side]++
        const after: [number, number] = [score[0], score[1]]
        return { turn: i + 1, side: t.side, seat: t.seat, label: d.label, score: after }
      }),
  )
}

/** The longest run of goals by one side before the other scored: its first and last goal. */
export function longestRun(goals: readonly SoccerGoal[], side?: number): { first: SoccerGoal; last: SoccerGoal; length: number } | null {
  let best: { first: SoccerGoal; last: SoccerGoal; length: number } | null = null
  let start = 0
  goals.forEach((g, i) => {
    if (i > 0 && goals[i - 1].side !== g.side) start = i
    const length = i - start + 1
    if ((side === undefined || g.side === side) && (!best || length > best.length)) best = { first: goals[start], last: g, length }
  })
  return best
}

/** The doubles a side has scored on, in the order it scored them. */
export const scoredDoubles = (turns: readonly SoccerTurn[], side: number): string[] => [
  ...new Set(goalsOf(turns).flatMap(g => (g.side === side ? [g.label] : []))),
]
