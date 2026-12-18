// The Stats page's Cricket numbers (Stats-Cricket.dc.html), from the stored details of the user's
// games (games/cricket.ts detail()). Marks, darts and rounds are the user's own seat; when a number
// closed is their side's (a team shares its marks), compared with the other sides.
import type { HistoryGame } from '../db/history.js'
import type { components } from '../schema/api.js'
import type { CricketDetail } from '../session/types.js'
import { OPEN, marksFor } from '../games/cricketRules.js'
import { round1, sum } from '../shared/math.js'

type CricketStats = components['schemas']['CricketStats']
type Insight = components['schemas']['StatsInsight']
type Leg = CricketDetail['legs'][number]

export type CricketGame = { game: HistoryGame; detail: CricketDetail }

const LAST_LEGS = 12
const MAX_MARKS = 9
const BULL = 25
/** Fewer than these and an average (a number's close, a month's marks per round) says too little. */
const ENOUGH_LEGS = 3
const ENOUGH_VISITS = 10

/** One leg as the page reads it: the user's visits and darts, and the round each side closed each target in. */
type LegFacts = {
  game: HistoryGame
  targets: number[]
  mine: number
  /** The user's visits' marks, in order. */
  marks: number[]
  /** Per target: the user's darts that landed on it and the marks they made. */
  darts: number[]
  dartMarks: number[]
  /** Per side, per target: the side's round when it closed it; undefined while open. */
  closed: Map<number, (number | undefined)[]>
  /** Standard Cricket only: lost the leg after leading on points, a number still open, going into its last visit. */
  lostAhead: boolean
}

const sideOf = (detail: CricketDetail, seat: number) => (detail.teams ? detail.teams.findIndex(t => t.seats.includes(seat)) : seat)

function legFacts(game: HistoryGame, detail: CricketDetail, leg: Leg, mySeat: number): LegFacts {
  const targets = detail.targets
  const mine = sideOf(detail, mySeat)
  const marksOf = new Map<number, number[]>()
  const pointsOf = new Map<number, number>()
  // Going into the leg's last visit (the winner's): were we ahead on points with a number still open?
  let aheadOpen = false
  const rounds = new Map<number, number>()
  const closed = new Map<number, (number | undefined)[]>()
  const marks: number[] = []
  const darts = targets.map(() => 0)
  const dartMarks = targets.map(() => 0)
  for (const [i, v] of leg.visits.entries()) {
    if (i === leg.visits.length - 1) {
      const mineNow = pointsOf.get(mine) ?? 0
      const others = [...pointsOf].filter(([side]) => side !== mine).map(([, p]) => p)
      const open = (marksOf.get(mine) ?? targets.map(() => 0)).some(m => m < OPEN)
      aheadOpen = open && mineNow > Math.max(0, ...others)
    }
    const side = sideOf(detail, v.seat)
    pointsOf.set(side, (pointsOf.get(side) ?? 0) + v.points)
    const round = (rounds.get(side) ?? 0) + 1
    rounds.set(side, round)
    const sideMarks = marksOf.get(side) ?? targets.map(() => 0)
    const closes = closed.get(side) ?? targets.map(() => undefined)
    for (const d of v.darts) {
      const hit = marksFor(d, targets)
      if (!hit) continue
      sideMarks[hit.target] += hit.marks
      if (sideMarks[hit.target] >= OPEN) closes[hit.target] ??= round
      if (v.seat === mySeat) {
        darts[hit.target]++
        dartMarks[hit.target] += hit.marks
      }
    }
    marksOf.set(side, sideMarks)
    closed.set(side, closes)
    if (v.seat === mySeat) marks.push(v.marks)
  }
  const winner = leg.winner === null ? null : sideOf(detail, leg.winner)
  // Cut-throat counts points the other way round; a forfeit decides a game without its darts
  const counts = game.config.mode !== 'cutthroat' && !game.seats.some(s => s.forfeited)
  const lostAhead = counts && winner !== null && winner !== mine && aheadOpen
  return { game, targets, mine, marks, darts, dartMarks, closed, lostAhead }
}

const average = (ns: number[]) => (ns.length ? round1(sum(ns) / ns.length) : null)
const targetName = (t: number) => (t === BULL ? 'Bull' : String(t))
/** 20 … 15, then the bull. */
const boardOrder = (a: number, b: number) => Number(a === BULL) - Number(b === BULL) || b - a
const monthName = (key: string) => new Date(`${key}-01T00:00:00Z`).toLocaleString('en', { month: 'long', timeZone: 'UTC' })

/** The target the user's side closed last (or never) most often, over the legs where one target alone was last. */
function dragInsight(legs: LegFacts[]): Insight | null {
  const times = new Map<number, number>()
  let counted = 0
  for (const l of legs) {
    const at = (l.closed.get(l.mine) ?? []).map(r => r ?? Infinity)
    const last = Math.max(...at)
    const lastOnes = l.targets.filter((_, i) => at[i] === last)
    if (lastOnes.length !== 1) continue
    counted++
    times.set(lastOnes[0], (times.get(lastOnes[0]) ?? 0) + 1)
  }
  const top = [...times].sort((a, b) => b[1] - a[1] || boardOrder(a[0], b[0])).at(0)
  if (!top || counted < ENOUGH_LEGS || top[1] < 2) return null
  return { lead: targetName(top[0]), text: `is where your legs drag on: you close it last in ${top[1]} of ${counted} legs.` }
}

/** The number the user's side closes earliest, when the other sides need longer for it. */
function fastestInsight(closes: Map<number, { mine: number[]; theirs: number[] }>): Insight | null {
  const best = [...closes]
    .filter(([, c]) => c.mine.length >= ENOUGH_LEGS && c.theirs.length >= ENOUGH_LEGS)
    .map(([target, c]) => ({ target, mine: average(c.mine) ?? 0, theirs: average(c.theirs) ?? 0 }))
    .filter(c => c.mine < c.theirs)
    .sort((a, b) => a.mine - b.mine || boardOrder(a.target, b.target))
    .at(0)
  if (!best) return null
  return { lead: targetName(best.target), text: `closes in round ${best.mine} on average. Your opponents need ${best.theirs}.` }
}

/** The latest month's marks per round against the month before it with enough rounds; best only when it beats every other month in the period. */
function monthInsight(legs: LegFacts[]): Insight | null {
  const months = new Map<string, number[]>()
  for (const l of legs) {
    const key = l.game.finished_at.toISOString().slice(0, 7)
    months.set(key, [...(months.get(key) ?? []), ...l.marks])
  }
  const mpr = [...months]
    .filter(([, marks]) => marks.length >= ENOUGH_VISITS)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, marks]) => ({ key, mpr: average(marks) ?? 0 }))
  const prev = mpr.at(-2)
  const last = mpr.at(-1)
  if (!prev || !last || last.mpr === prev.mpr) return null
  const diff = round1(last.mpr - prev.mpr)
  const best = mpr.length >= 3 && mpr.every(m => m === last || m.mpr < last.mpr) ? ' Your best month of the period.' : ''
  return { lead: `${diff > 0 ? '+' : '−'}${Math.abs(diff)}`, text: `MPR in ${monthName(last.key)} against ${monthName(prev.key)}.${best}` }
}

function aheadInsight(legs: LegFacts[]): Insight | null {
  const n = legs.filter(l => l.lostAhead).length
  return n === 0
    ? null
    : { lead: `${n}×`, text: "you led on points going into a leg's last visit, with a number still open, and lost the leg." }
}

/** The Cricket page's numbers over these games (newest first). */
export function cricketReport(list: CricketGame[]): Omit<CricketStats, 'range'> {
  const legs = [...list]
    .reverse()
    .flatMap(({ game, detail }) => {
      const seat = game.mySeat
      return seat === null ? [] : detail.legs.map(leg => legFacts(game, detail, leg, seat))
    })
    .filter(l => l.marks.length > 0)
  const targets = [...new Set(legs.flatMap(l => l.targets))].sort(boardOrder)
  const numbers = new Map(targets.map(target => [target, { target, darts: 0, marks: 0 }]))
  const closes = new Map<number, { mine: number[]; theirs: number[] }>(targets.map(t => [t, { mine: [], theirs: [] }]))
  for (const l of legs) {
    l.targets.forEach((target, i) => {
      const n = numbers.get(target)
      if (n) {
        n.darts += l.darts[i]
        n.marks += l.dartMarks[i]
      }
      for (const [side, rounds] of l.closed) {
        const r = rounds[i]
        if (r !== undefined) closes.get(target)?.[side === l.mine ? 'mine' : 'theirs'].push(r)
      }
    })
  }
  const legRows = legs.map(l => ({ mpr: average(l.marks) ?? 0, gameId: l.game.id, finishedAt: l.game.finished_at.toISOString() }))
  const visits = legs.flatMap(l => l.marks)
  const contested = list.filter(g => g.game.seats.length >= 2)
  const won = contested.filter(g => g.game.seats.find(s => s.seat === g.game.mySeat)?.placement === 1)
  return {
    games: list.length,
    wins: won.length,
    contested: contested.length,
    mpr: average(visits),
    bestLeg: legRows.reduce<(typeof legRows)[number] | null>((b, l) => (b === null || l.mpr > b.mpr ? l : b), null),
    fivePlus: visits.filter(m => m >= 5).length,
    legs: legRows.slice(-LAST_LEGS),
    numbers: [...numbers.values()],
    closes: targets.map(target => {
      const mine = closes.get(target)?.mine ?? []
      return { target, round: average(mine), legs: mine.length }
    }),
    rounds: Array.from({ length: MAX_MARKS + 1 }, (_, m) => visits.filter(v => Math.min(v, MAX_MARKS) === m).length),
    insights: [dragInsight(legs), fastestInsight(closes), monthInsight(legs), aheadInsight(legs)].filter(i => i !== null),
  }
}
