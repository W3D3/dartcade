// The Cricket stats page's wording (Stats-Cricket.dc.html): its row of numbers and the rows of its
// lists, from GET /api/stats/cricket.
import type { CricketStats } from '$lib/api'
import type { ModeTile } from './modes'
import type { BarItem } from './view'
import { dayMonth, plural } from '$lib/fmt'
import { pct } from './trend'

const one = (n: number | null) => (n === null ? '–' : n.toFixed(1))
export const targetName = (t: number): string => (t === 25 ? 'Bull' : String(t))

export function cricketTiles(s: CricketStats): ModeTile[] {
  return [
    { label: 'Marks per round', value: one(s.mpr), sub: `MPR · ${plural(s.games, 'game')}` },
    { label: 'Win rate', value: pct(s.contested ? s.wins / s.contested : null), sub: `${s.wins} of ${plural(s.contested, 'game')}` },
    { label: 'Best leg', value: one(s.bestLeg?.mpr ?? null), sub: s.bestLeg ? `MPR · ${dayMonth(new Date(s.bestLeg.finishedAt))}` : 'MPR' },
    { label: '5+ mark rounds', value: String(s.fivePlus), sub: `${one(s.games ? s.fivePlus / s.games : null)} per game` },
  ]
}

/** Marks per dart on each number; null where no dart landed. */
export const marksPerDart = (s: CricketStats): (number | null)[] => s.numbers.map(n => (n.darts ? n.marks / n.darts : null))

/** The round each number closes in, the bar's length out of the longest (at least 10 rounds). */
export function closeItems(s: CricketStats): BarItem[] {
  const longest = Math.max(10, ...s.closes.map(c => c.round ?? 0))
  return s.closes.map(c => ({
    key: String(c.target),
    name: targetName(c.target),
    fill: (c.round ?? 0) / longest,
    value: c.round === null ? 'never' : `round ${c.round.toFixed(1)}`,
    detail: c.round === null ? undefined : plural(c.legs, 'leg'),
  }))
}
