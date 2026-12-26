// Pure view helpers for Dart Soccer: the header and rules lines, what a turn did, the goals as a
// timeline and the result's key moments. Fed by the SoccerGame snapshot or the SoccerDetail.
import type { SoccerGame } from '../api/game-ws'
import { plural } from '../fmt.js'
import { dartsWithBall, goalsOf, longestRun, type SoccerDart, type SoccerTurn } from '$shared/soccer'

export { goalsOf }
export type { SoccerDart, SoccerTurn }

/** "First to 10 · unique doubles". */
export const soccerRules = (c: { goals: number; unique: boolean }): string => `First to ${c.goals}${c.unique ? ' · unique doubles' : ''}`

/** The turn being thrown (or the last one, once the game is over). */
export const turnNumber = (g: Pick<SoccerGame, 'turns' | 'phase'>): number => Math.max(1, g.turns.length + (g.phase === 'finished' ? 0 : 1))

/** "First to 10 · Turn 21". */
export const soccerMeta = (g: SoccerGame): string => `${soccerRules(g.cfg)} · Turn ${turnNumber(g)}`

/** The seats of each side, in seat order. */
export const sideSeats = (teamOf: readonly number[]): [number[], number[]] => [
  teamOf.flatMap((t, i) => (t === 0 ? [i] : [])),
  teamOf.flatMap((t, i) => (t === 1 ? [i] : [])),
]

/** A dart's label as a player reads it: the bullseye is "Bullseye", the outer bull "Bull". */
export const dartName = (label: string): string => (label === 'D25' ? 'Bullseye' : label === 'S25' ? 'Bull' : label)

/** What a turn did, in a word or two: "Ball + goal", "2 goals", "Ball won", "—". */
export function turnResult(darts: readonly SoccerDart[]): string {
  const goals = darts.filter(d => d.outcome === 'goal').length
  const ball = darts.some(d => d.outcome === 'ball')
  if (ball && goals) return goals === 1 ? 'Ball + goal' : `Ball + ${goals} goals`
  if (goals) return plural(goals, 'goal')
  if (ball) return 'Ball won'
  return darts.some(d => d.outcome === 'repeat') ? 'Already scored' : '—'
}

/** The darts that mattered, in order: "S25, then D20", "D16". Empty when none did. */
export const turnTrail = (darts: readonly SoccerDart[]): string =>
  darts
    .filter(d => d.outcome === 'ball' || d.outcome === 'goal')
    .map(d => d.label)
    .join(', then ')

/** A share as a whole percentage: "52%"; "—" of nothing. */
export const pct = (n: number, of: number): string => (of > 0 ? `${Math.round((n / of) * 100)}%` : '—')

/** "6 – 5", the given side first. */
export const scoreLine = (score: readonly number[], side = 0): string => `${score[side]} – ${score[1 - side]}`

export type Moment = { side: number; label: string; text: string }

/** The result's key moments: a fast start, the longest run of goals (3 or more), the first bullseye goal and the winner. */
export function keyMoments(turns: readonly SoccerTurn[], winner: number | null): Moment[] {
  const goals = goalsOf(turns)
  const out: Moment[] = []
  const fast = goals.find(g => g.turn <= 4 && g.score[g.side] === 2 && g.score[1 - g.side] === 0)
  if (fast) {
    const doubles = goals.filter(g => g.side === fast.side && g.turn <= fast.turn).map(g => g.label)
    out.push({ side: fast.side, label: 'Fast start', text: `2–0 in turn ${fast.turn} · ${doubles.join(' · ')}` })
  }
  const run = longestRun(goals)
  if (run && run.length >= 3) {
    const from = run.first.score.map((n, s) => (s === run.first.side ? n - 1 : n))
    out.push({
      side: run.first.side,
      label: 'Goal run',
      text: `${run.length} in a row · ${scoreLine(from, run.first.side)} to ${scoreLine(run.last.score, run.first.side)}`,
    })
  }
  const bullseye = goals.find(g => g.label === 'D25')
  if (bullseye) {
    const t = turns[bullseye.turn - 1]
    const trail = t.darts.some(d => d.outcome === 'ball') ? 'Bull, then bullseye' : 'Bullseye'
    out.push({ side: bullseye.side, label: 'Bullseye goal', text: `${trail} in turn ${bullseye.turn}` })
  }
  const last = goals.at(-1)
  if (winner !== null && last && last.side === winner) {
    const t = turns[last.turn - 1]
    const won = t.darts.some(d => d.outcome === 'ball')
    out.push({ side: winner, label: 'Winner', text: `${won ? 'Bull, then ' : ''}${last.label} in turn ${last.turn}` })
  }
  return out
}

/** How the winner got the deciding goal: the turn they last won the ball in (`back`: from the other side), if they did, and the double. */
export function winningStory(
  turns: readonly SoccerTurn[],
  winner: number,
): { ballTurn: number | null; back: boolean; double: string } | null {
  const last = goalsOf(turns).at(-1)
  if (!last || last.side !== winner) return null
  let ballTurn: number | null = null
  let back = false
  turns.forEach((t, i) => {
    if (t.side !== winner || !dartsWithBall(t).some(d => d.dart.outcome === 'ball')) return
    ballTurn = i + 1
    back = t.ballBefore !== null
  })
  return { ballTurn, back, double: last.label }
}
