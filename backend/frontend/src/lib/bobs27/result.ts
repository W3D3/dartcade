// A finished (or forfeited) Bob's 27 told per player: doubles hit, best round, longest run of rounds
// with a hit, how far they got, and the game's highlights. Read by the win screen (from the snapshot)
// and the details page (from the stored detail); both carry each seat's rounds in order.
import { plural } from '../fmt.js'
import { START_SCORE, targetLabel } from '$shared/bobs27'
import { deltaText, scoreText } from './view.js'

export type Round = { round: number; darts: number; hits: number; delta: number }
export type Streak = { length: number; from: number; to: number }

export type SeatSummary = {
  hits: number
  darts: number
  /** The round that added the most; null without a hit. */
  best: Round | null
  /** The longest run of rounds with at least one hit; null without a hit. */
  streak: Streak | null
  /** The round the seat went out in; null when it played on to the end. */
  out: number | null
}

export function summarize(rounds: readonly Round[], out: number | null): SeatSummary {
  let best: Round | null = null
  let streak: Streak | null = null
  let start = -1
  for (const [i, r] of rounds.entries()) {
    if (r.delta > 0 && (best === null || r.delta > best.delta)) best = r
    if (r.hits === 0) {
      start = -1
      continue
    }
    if (start < 0 || rounds[i - 1].round !== r.round - 1) start = i
    const length = i - start + 1
    if (streak === null || length > streak.length) streak = { length, from: rounds[start].round, to: r.round }
  }
  return {
    hits: rounds.reduce((n, r) => n + r.hits, 0),
    darts: rounds.reduce((n, r) => n + r.darts, 0),
    best,
    streak,
    out,
  }
}

/** "Bull", "D12": the double the seat got to. */
export const reached = (s: SeatSummary, targets: readonly number[]): string => targetLabel(targets[(s.out ?? targets.length) - 1])

/** "D15 · +60", or "–" without a hit. */
export const bestRoundText = (s: SeatSummary, targets: readonly number[]): string =>
  s.best ? `${targetLabel(targets[s.best.round - 1])} · ${deltaText(s.best.delta)}` : '–'

/** "5 rounds", or "–". */
export const streakText = (s: SeatSummary): string => (s.streak ? plural(s.streak.length, 'round') : '–')

export type Highlight = { seat: number; label: string; text: string }

type Seat = { rounds: readonly Round[]; summary: SeatSummary }

/** The four lines under the result (each follows the player's name): the bull to finish, the best round, the longest hit streak and the closest call. */
export function highlights(seats: readonly Seat[], targets: readonly number[], winner: number | null): Highlight[] {
  const out: Highlight[] = []
  const t = (round: number) => targetLabel(targets[round - 1])
  const last = winner === null ? undefined : seats[winner].rounds.at(-1)
  if (winner !== null && last && last.hits > 0 && targets[last.round - 1] === 25 && last.round === targets.length) {
    out.push({
      seat: winner,
      label: 'Bull to finish',
      text: `hit the bull with the last visit: ${deltaText(last.delta)}.`,
    })
  }
  const best = seats.reduce<{ seat: number; round: Round } | null>((acc, s, seat) => {
    const r = s.summary.best
    return r && (acc === null || r.delta > acc.round.delta) ? { seat, round: r } : acc
  }, null)
  if (best)
    out.push({
      seat: best.seat,
      label: 'Best round',
      text: `${deltaText(best.round.delta)} on ${t(best.round.round)}.`,
    })
  const streak = seats.reduce<{ seat: number; streak: Streak } | null>((acc, s, seat) => {
    const r = s.summary.streak
    return r && r.length >= 3 && (acc === null || r.length > acc.streak.length) ? { seat, streak: r } : acc
  }, null)
  if (streak) {
    const { length, from, to } = streak.streak
    out.push({
      seat: streak.seat,
      label: 'Hit streak',
      text: `hit at least one double ${length} rounds in a row, ${t(from)} to ${t(to)}.`,
    })
  }
  const close = closestCall(seats)
  if (close) {
    const { seat, index, score } = close
    const rounds = seats[seat].rounds
    const after = rounds.at(index + 1)
    const then = after ? `, then ${after.hits > 0 ? 'hit' : 'needed'} ${t(after.round)}` : ''
    out.push({
      seat,
      label: 'Close call',
      text: `hung on with ${score} after missing ${t(rounds[index].round)}${then}.`,
    })
  }
  return out
}

// The lowest score anyone was left on after a round without a hit and stayed in (at most 20)
function closestCall(seats: readonly Seat[]): { seat: number; index: number; score: number } | null {
  let found: { seat: number; index: number; score: number } | null = null
  seats.forEach((s, seat) => {
    let score = START_SCORE
    s.rounds.forEach((r, index) => {
      score += r.delta
      if (r.delta < 0 && score >= 0 && score <= 20 && (found === null || score < found.score)) found = { seat, index, score }
    })
  })
  return found
}

/** The headline's line: "321 points to Christoph's 197". */
export const marginText = (winner: { name: string; score: number }, second: { name: string; score: number } | undefined): string =>
  second ? `${scoreText(winner.score)} points to ${second.name}’s ${scoreText(second.score)}` : plural(winner.score, 'point')
