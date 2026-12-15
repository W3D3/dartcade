// The Stats page's Higher Lower numbers (Stats-HiLo.dc.html), from the stored details of the user's
// games (games/hilo.ts detail()): their own visits, each with the bars it faced (the bars after the
// visit before it, or the start), and how each game ended for them.
import type { HistoryGame } from '../db/history.js'
import type { components } from '../schema/api.js'
import type { HiloDetail } from '../session/types.js'
import { round1, sum } from '../shared/math.js'

type HiloStats = components['schemas']['HiloStats']
type Insight = components['schemas']['StatsInsight']

export type HiloGame = { game: HistoryGame; detail: HiloDetail }

const LAST_GAMES = 11
const BIN = 20
/** Scores 0–19, 20–39, … 160–179 (nine bins), then 180 on its own. */
const BINS = 10
const MAX = 180
/** A life lost between the bars by this many points or fewer was one dart from moving one. */
const NEAR = 5
const ENOUGH_LIVES = 3

const median = (ns: number[]) => {
  if (ns.length === 0) return null
  const s = [...ns].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2)
}
const binOf = (total: number) => (total >= MAX ? BINS - 1 : Math.floor(total / BIN))

/** One of the user's visits, with the bars it had to beat. */
type Visit = {
  game: HistoryGame
  round: number
  total: number
  outcome: HiloDetail['visits'][number]['outcome']
  high: number
  low: number
}

function visitsOf({ game, detail }: HiloGame): Visit[] {
  const out: Visit[] = []
  let bars = detail.start
  for (const v of detail.visits) {
    if (v.seat === game.mySeat) out.push({ game, round: v.round, total: v.total, outcome: v.outcome, high: bars.high, low: bars.low })
    bars = { high: v.high, low: v.low }
  }
  return out
}

const lost = (v: Visit) => v.outcome === 'between' || v.outcome === 'miss'
const near = (v: Visit) => v.outcome === 'between' && Math.min(Math.abs(v.total - v.high), Math.abs(v.total - v.low)) <= NEAR

/** The longest run of the user's visits without losing a life, in one game. */
function longestRun(games: Visit[][]): number {
  let best = 0
  for (const visits of games) {
    let run = 0
    for (const v of visits) {
      run = lost(v) ? 0 : run + 1
      best = Math.max(best, run)
    }
  }
  return best
}

/** The bins from the one holding the lower quartile of the scores to the one holding the upper. */
function usualOf(totals: number[]): HiloStats['usual'] {
  if (totals.length === 0) return null
  const s = [...totals].sort((a, b) => a - b)
  return { from: binOf(s[Math.floor((s.length - 1) / 4)]), to: binOf(s[Math.floor(((s.length - 1) * 3) / 4)]) }
}

/** The two neighbouring bins (40 points) most visits landed in. */
function comfortInsight(scores: number[]): Insight | null {
  const total = sum(scores)
  // 180 is no range to be comfortable in: pairs of the 20-point bins only
  const pairs = scores.slice(0, BINS - 2).map((n, i) => ({ from: i * BIN, n: n + scores[i + 1] }))
  const sorted = pairs.sort((a, b) => b.n - a.n)
  const best = sorted.at(0)
  // Your comfort zone only when one range holds strictly the most visits
  if (!best || total === 0 || best.n / total < 0.4 || best.n === sorted.at(1)?.n) return null
  return {
    lead: `${best.from}–${best.from + 2 * BIN - 1}`,
    text: `is your comfort zone: ${Math.round((best.n / total) * 100)}% of your visits land there.`,
  }
}

/** The round the user lost strictly the most lives in, and how far apart the bars were at those visits. */
function roundInsight(visits: Visit[]): Insight | null {
  const byRound = new Map<number, Visit[]>()
  for (const v of visits.filter(lost)) byRound.set(v.round, [...(byRound.get(v.round) ?? []), v])
  const sorted = [...byRound].sort((a, b) => b[1].length - a[1].length)
  const worst = sorted.at(0)
  if (!worst || worst[1].length < ENOUGH_LIVES || worst[1].length === sorted.at(1)?.[1].length) return null
  const gap = Math.round(sum(worst[1].map(v => v.high - v.low)) / worst[1].length)
  return { lead: `Rd ${worst[0]}`, text: `is where you lose most lives: the bars are ${gap} apart on average when you do.` }
}

/** The Higher Lower page's numbers over these games (newest first). */
export function hiloReport(list: HiloGame[]): Omit<HiloStats, 'range'> {
  const ordered = [...list].reverse().filter(g => g.game.mySeat !== null)
  const games = ordered.map(visitsOf)
  const visits = games.flat()
  const contested = ordered.filter(g => g.detail.seats.length >= 2)
  const place = (g: HiloGame) => g.detail.seats.at(g.game.mySeat ?? -1)?.place
  const seatCounts = contested.map(g => g.detail.seats.length)
  const scores = Array.from({ length: BINS }, (_, i) => visits.filter(v => binOf(v.total) === i).length)
  const highs = visits.filter(v => v.outcome === 'high').map(v => v.total)
  const lows = visits.filter(v => v.outcome === 'low').map(v => v.total)
  const lastRound = (g: HiloGame) => Math.max(1, ...g.detail.visits.map(v => v.round))
  return {
    games: list.length,
    wins: contested.filter(g => place(g) === 1).length,
    contested: contested.length,
    averagePlace: contested.length ? round1(sum(contested.map(g => place(g) ?? 0)) / contested.length) : null,
    seats: seatCounts.length ? { min: Math.min(...seatCounts), max: Math.max(...seatCounts) } : null,
    visits: visits.length,
    survived: visits.filter(v => !lost(v)).length,
    longestRun: longestRun(games),
    lives: {
      between: visits.filter(v => v.outcome === 'between' && !near(v)).length,
      miss: visits.filter(v => v.outcome === 'miss').length,
      near: visits.filter(near).length,
    },
    scores,
    usual: usualOf(visits.map(v => v.total)),
    rounds: ordered.slice(-LAST_GAMES).map(g => {
      const out = g.detail.seats.at(g.game.mySeat ?? -1)?.outRound ?? null
      return { rounds: out ?? lastRound(g), gameId: g.game.id, finishedAt: g.game.finished_at.toISOString() }
    }),
    bars: {
      highestHigh: highs.length ? Math.max(...highs) : null,
      lowestLow: lows.length ? Math.min(...lows) : null,
      usualHigh: median(highs),
      usualLow: median(lows),
    },
    insights: [
      comfortInsight(scores),
      lows.length ? { lead: String(Math.min(...lows)), text: 'is the lowest LOW you set.' } : null,
      roundInsight(visits),
    ].filter(i => i !== null),
  }
}
