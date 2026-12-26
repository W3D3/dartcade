// The Stats page's Bob's 27 numbers (Stats-Bobs27.dc.html), from the stored details of the user's
// games (games/bobs27.ts detail()): their own seat's score, hits on each double, where their games
// ended and their best game round by round.
import type { HistoryGame } from '../db/history.js'
import type { components } from '../schema/api.js'
import type { Bobs27Detail } from '../session/types.js'
import { BULL, targetLabel } from '../shared/bobs27.js'
import { round1, sum } from '../shared/math.js'

type Bobs27Stats = components['schemas']['Bobs27Stats']
type Insight = components['schemas']['StatsInsight']

export type Bobs27Game = { game: HistoryGame; detail: Bobs27Detail }

const LAST_GAMES = 12
/** Fewer darts than this at a double and its hit rate says too little to call it the best. */
const ENOUGH_DARTS = 9
/** The bull's rate needs at least two bull rounds to be worth a line. */
const ENOUGH_BULL = 6
/** Halves of at least this many games before comparing the newer with the older. */
const TREND_HALF = 3
/** Where a game ended, by the double the user went out on; the last band takes the bull. */
const BANDS = [
  [1, 5],
  [6, 10],
  [11, 15],
  [16, BULL],
] as const

/** One game as the page reads it: the user's seat and their rounds, in order. */
type Played = { game: HistoryGame; detail: Bobs27Detail; seat: Bobs27Detail['seats'][number]; rounds: Bobs27Detail['visits'] }

function playedOf({ game, detail }: Bobs27Game): Played | null {
  const me = game.mySeat
  const seat = me === null ? undefined : detail.seats.at(me)
  if (me === null || !seat) return null
  return { game, detail, seat, rounds: detail.visits.filter(v => v.seat === me) }
}

/** Hits and darts per double over every game, D1 first, the bull last. */
function doublesOf(played: Played[]): Bobs27Stats['doubles'] {
  const by = new Map<number, { target: number; hits: number; darts: number }>()
  for (const r of played.flatMap(p => p.rounds)) {
    const d = by.get(r.target) ?? { target: r.target, hits: 0, darts: 0 }
    by.set(r.target, { target: r.target, hits: d.hits + r.hits, darts: d.darts + r.darts })
  }
  return [...by.values()].sort((a, b) => a.target - b.target)
}

function endsOf(played: Played[]): Bobs27Stats['ends'] {
  const outAt = played.flatMap(p => (p.seat.out === null ? [] : [p.detail.targets[p.seat.out - 1]]))
  return {
    finished: played.filter(p => p.seat.out === null).length,
    out: BANDS.map(([from, to]) => ({ from, to, games: outAt.filter(t => t >= from && t <= to).length })),
  }
}

const rate = (d: { hits: number; darts: number }) => d.hits / d.darts

/** The doubles (not the bull, which has its own line) the user hit most and least often, over those with
 *  enough darts, each only when it is strictly ahead of (or behind) the rest. The chart and the insight both read these. */
function extremesOf(doubles: Bobs27Stats['doubles']): { best: Bobs27Stats['doubles'][number] | null; weakest: number | null } {
  const sorted = doubles.filter(d => d.target !== BULL && d.darts >= ENOUGH_DARTS).sort((a, b) => rate(b) - rate(a))
  const [first, second] = [sorted.at(0), sorted.at(1)]
  const [last, beforeLast] = [sorted.at(-1), sorted.at(-2)]
  return {
    best: first && second && rate(first) > rate(second) ? first : null,
    weakest: last && beforeLast && rate(last) < rate(beforeLast) ? last.target : null,
  }
}

function bestDoubleInsight(best: Bobs27Stats['doubles'][number] | null): Insight | null {
  return best && { lead: targetLabel(best.target), text: `is your best double: ${Math.round(rate(best) * 100)}% of your darts hit it.` }
}

function bullInsight(doubles: Bobs27Stats['doubles']): Insight | null {
  const bull = doubles.find(d => d.target === BULL)
  if (!bull || bull.darts < ENOUGH_BULL) return null
  return {
    lead: `${Math.round(rate(bull) * 100)}%`,
    text: 'of your darts hit the inner bull. Each one adds 50; a bull round without one takes 50 off.',
  }
}

/** The double the user went out on most, when it happened more than once and more than at any other. */
function dropInsight(played: Played[]): Insight | null {
  const outs = new Map<number, number>()
  for (const p of played) {
    if (p.seat.out === null) continue
    const target = p.detail.targets[p.seat.out - 1]
    outs.set(target, (outs.get(target) ?? 0) + 1)
  }
  const ranked = [...outs.entries()].sort((a, b) => b[1] - a[1])
  const first = ranked.at(0)
  const second = ranked.at(1)
  if (!first || first[1] < 2 || first[1] === second?.[1]) return null
  return { lead: targetLabel(first[0]), text: `is where you went out most: ${first[1]} of your ${played.length} games.` }
}

/** The average of the newer half of the games against the older half (played is oldest first). */
function trendInsight(played: Played[]): Insight | null {
  const half = Math.floor(played.length / 2)
  if (half < TREND_HALF) return null
  const avg = (ps: Played[]) => sum(ps.map(p => p.seat.total)) / ps.length
  const diff = Math.round(avg(played.slice(-half)) - avg(played.slice(0, half)))
  if (diff === 0) return null
  return {
    lead: diff > 0 ? `+${diff}` : `−${-diff}`,
    text: `on your average score over your last ${half} games, against the ${half} before.`,
  }
}

/** The Bob's 27 page's numbers over these games (newest first). */
export function bobs27Report(list: Bobs27Game[]): Omit<Bobs27Stats, 'range'> {
  const played = [...list].reverse().flatMap(g => playedOf(g) ?? [])
  const totals = played.map(p => p.seat.total)
  // The best score, the earlier game on a tie
  const best = played.reduce<Played | null>((acc, p) => (acc === null || p.seat.total > acc.seat.total ? p : acc), null)
  const lengths = new Set(played.map(p => p.detail.targets.length))
  const doubles = doublesOf(played)
  const extremes = extremesOf(doubles)
  return {
    games: played.length,
    average: totals.length ? round1(sum(totals) / totals.length) : null,
    best: best && { score: best.seat.total, gameId: best.game.id, finishedAt: best.game.finished_at.toISOString() },
    hits: sum(doubles.map(d => d.hits)),
    darts: sum(doubles.map(d => d.darts)),
    rounds: lengths.size === 1 ? [...lengths][0] : null,
    scores: played.slice(-LAST_GAMES).map(p => ({ score: p.seat.total, gameId: p.game.id, finishedAt: p.game.finished_at.toISOString() })),
    doubles,
    bestDouble: extremes.best?.target ?? null,
    weakestDouble: extremes.weakest,
    ends: endsOf(played),
    bestGame: best && {
      score: best.seat.total,
      rounds: best.rounds.map(r => ({ target: r.target, darts: r.darts, hits: r.hits, delta: r.delta })),
    },
    insights: [bestDoubleInsight(extremes.best), bullInsight(doubles), dropInsight(played), trendInsight(played)].filter(i => i !== null),
  }
}
