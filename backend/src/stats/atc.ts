// The Stats page's Around the Clock numbers (Stats-ATC.dc.html), from the stored details of the
// user's games (games/atc.ts detail()): their own seat's progress (the darts each target took) and
// their darts, in order. The two bull targets (21 = 25, 22 = bull) are one target here, 25.
import type { HistoryGame } from '../db/history.js'
import type { components } from '../schema/api.js'
import type { AtcDetail } from '../session/types.js'
import { SEGS } from '../shared/board.js'
import { plural } from '../shared/plural.js'
import { round1, sum } from '../shared/math.js'

type AtcStats = components['schemas']['AtcStats']
type Insight = components['schemas']['StatsInsight']
type Step = AtcDetail['progress'][number]['steps'][number]
type Dart = AtcDetail['visits'][number]['darts'][number]

export type AtcGame = { game: HistoryGame; detail: AtcDetail }

const LAST_FINISHES = 6
const BULL = 25
/** Fewer tries than this and a target's average says too little to name it hardest or easiest. */
const ENOUGH_TRIES = 3

/** 1–20 as they are; both bull targets are the bull. */
const targetOf = (t: number) => (t > 20 ? BULL : t)
const targetName = (t: number) => (t === BULL ? 'Bull' : String(t))
const monthName = (key: string) => new Date(`${key}-01T00:00:00Z`).toLocaleString('en', { month: 'long', timeZone: 'UTC' })

/** One game as the page reads it: the user's steps and darts. */
type Run = { game: HistoryGame; steps: Step[]; darts: Dart[]; finished: number | null }

function runOf({ game, detail }: AtcGame): Run | null {
  const seat = game.mySeat
  const steps = detail.progress.find(p => p.seat === seat)?.steps
  if (seat === null || !steps || steps.length === 0) return null
  const darts = detail.visits.filter(v => v.seat === seat).flatMap(v => v.darts)
  const done = steps.length === detail.sequence.length && steps.every(s => s.hit)
  return { game, steps, darts, finished: done ? sum(steps.map(s => s.darts)) : null }
}

/** The board's neighbours of a number: anticlockwise (left, as you face it) and clockwise. */
function neighbours(n: number): { left: number; right: number } {
  const i = SEGS.indexOf(n)
  return { left: SEGS[(i + SEGS.length - 1) % SEGS.length], right: SEGS[(i + 1) % SEGS.length] }
}

/** Where the darts that missed a number landed. Each step took its darts in order: all but the hit missed. */
function missesOf(runs: Run[]): AtcStats['misses'] {
  const out = { left: 0, right: 0, other: 0 }
  for (const r of runs) {
    let at = 0
    for (const step of r.steps) {
      const thrown = r.darts.slice(at, at + step.darts)
      at += step.darts
      if (step.target > 20) continue
      const { left, right } = neighbours(step.target)
      for (const d of step.hit ? thrown.slice(0, -1) : thrown) {
        const n = d.segment.multiplier === 0 ? 0 : d.segment.number
        if (n === left) out.left++
        else if (n === right) out.right++
        else out.other++
      }
    }
  }
  return out
}

/** The longest run of targets each hit with its first dart, in one game. */
function firstDartStreak(runs: Run[]): AtcStats['streak'] {
  let best: AtcStats['streak'] = null
  for (const r of runs) {
    let from = 0
    let length = 0
    r.steps.forEach((s, i) => {
      if (s.darts === 1 && s.hit) {
        if (length === 0) from = i
        length++
        if (!best || length > best.length) best = { length, from: targetOf(r.steps[from].target), to: targetOf(s.target) }
      } else if (s.darts > 0) length = 0
    })
  }
  return best
}

function targetInsights(targets: AtcStats['targets']): Insight[] {
  const known = targets.flatMap(t => (t.darts !== null && t.tries >= ENOUGH_TRIES ? [{ target: t.target, darts: t.darts }] : []))
  if (known.length < 2) return []
  const byDarts = [...known].sort((a, b) => a.darts - b.darts)
  const easiest = byDarts[0]
  const hardest = byDarts[byDarts.length - 1]
  const next = byDarts[byDarts.length - 2]
  // Said only when it holds: the hardest needs more than twice the darts of every other target
  const double = hardest.darts > 2 * next.darts ? ', more than double any other' : ''
  return [
    { lead: targetName(hardest.target), text: `is your nemesis: ${plural(hardest.darts, 'dart')} on average${double}.` },
    { lead: targetName(easiest.target), text: `is your easiest target: ${plural(easiest.darts, 'dart')}.` },
  ]
}

/** In the month of the latest finish: its first finish against its latest, the month named (it need not be this one). */
function monthInsight(runs: Run[]): Insight | null {
  const finished = runs.filter(r => r.finished !== null)
  const month = finished.at(-1)?.game.finished_at.toISOString().slice(0, 7)
  const inMonth = finished.filter(r => r.game.finished_at.toISOString().slice(0, 7) === month)
  const first = inMonth.at(0)?.finished
  const last = inMonth.at(-1)?.finished
  if (!month || inMonth.length < 2 || first == null || last == null || first === last) return null
  const diff = last - first
  return {
    lead: `${diff > 0 ? '+' : '−'}${Math.abs(diff)}`,
    text: `darts from your first finish in ${monthName(month)} (${first}) to your latest (${last}).`,
  }
}

/** The Around the Clock page's numbers over these games (newest first). */
export function atcReport(list: AtcGame[]): Omit<AtcStats, 'range'> {
  const runs = [...list].reverse().flatMap(g => runOf(g) ?? [])
  const finished = runs.filter((r): r is Run & { finished: number } => r.finished !== null)
  const best = finished.reduce<(typeof finished)[number] | null>((b, r) => (b === null || r.finished < b.finished ? r : b), null)
  const tries = new Map<number, number[]>()
  for (const r of runs) {
    for (const s of r.steps) {
      if (!s.hit || s.darts === 0) continue
      const t = targetOf(s.target)
      tries.set(t, [...(tries.get(t) ?? []), s.darts])
    }
  }
  const targets = [...Array.from({ length: 20 }, (_, i) => i + 1), BULL].map(target => {
    const ds = tries.get(target) ?? []
    return { target, darts: ds.length ? round1(sum(ds) / ds.length) : null, tries: ds.length }
  })
  const allTries = [...tries.values()].flat()
  const darts = sum(runs.map(r => r.darts.length))
  const hits = sum(runs.map(r => r.steps.filter(s => s.hit && s.darts > 0).length))
  const ref = (r: Run & { finished: number }) => ({ darts: r.finished, gameId: r.game.id, finishedAt: r.game.finished_at.toISOString() })
  return {
    games: list.length,
    finished: finished.length,
    bestFinish: best && ref(best),
    averageFinish: finished.length ? round1(sum(finished.map(r => r.finished)) / finished.length) : null,
    darts,
    hits,
    streak: firstDartStreak(runs),
    targets,
    overall: allTries.length ? round1(sum(allTries) / allTries.length) : null,
    finishes: finished.slice(-LAST_FINISHES).map(ref),
    bestGame: best ? best.steps.map(s => ({ target: targetOf(s.target), darts: s.darts })) : [],
    misses: missesOf(runs),
    insights: [...targetInsights(targets), monthInsight(runs)].filter(i => i !== null),
  }
}
