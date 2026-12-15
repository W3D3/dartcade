// The Higher Lower stats page's wording (Stats-HiLo.dc.html): its row of numbers, how lives were
// lost, the score chart's bins and the bars set, from GET /api/stats/hilo.
import type { HiloStats } from '$lib/api'
import { plural } from '$lib/fmt'
import type { ModeTile } from './modes'
import type { BarItem } from './view'
import { pct } from './trend'

export function hiloTiles(s: HiloStats): ModeTile[] {
  const seats = s.seats && (s.seats.min === s.seats.max ? `${s.seats.min}` : `${s.seats.min}–${s.seats.max}`)
  return [
    { label: 'Wins', value: String(s.wins), sub: `of ${plural(s.contested, 'game')} · ${pct(s.contested ? s.wins / s.contested : null)}` },
    {
      label: 'Average place',
      value: s.averagePlace === null ? '–' : s.averagePlace.toFixed(1),
      sub: seats ? `in ${seats} player games` : 'with others',
    },
    { label: 'Visits survived', value: pct(s.visits ? s.survived / s.visits : null), sub: `of ${plural(s.visits, 'visit')}` },
    { label: 'Longest run', value: String(s.longestRun), sub: 'visits without losing a life' },
  ]
}

export const livesLost = (s: HiloStats): number => s.lives.between + s.lives.miss + s.lives.near

export function lifeItems(s: HiloStats): BarItem[] {
  const rows: [string, string, number][] = [
    ['between', 'Between the bars', s.lives.between],
    ['miss', 'Missed the board or stopped short', s.lives.miss],
    ['near', 'Within 5 points of a bar', s.lives.near],
  ]
  const most = Math.max(1, ...rows.map(r => r[2]))
  return rows.map(([key, name, n], i) => ({ key, name, fill: n / most, value: String(n), bright: i === 0 }))
}

/** "7 lives went by 5 points or fewer."; null when none did. */
export const nearLine = (s: HiloStats): string | null =>
  s.lives.near ? `${plural(s.lives.near, 'life', 'lives')} went by 5 points or fewer.` : null

/** The score chart's columns: "0", "20", … "160", "180". */
export const scoreLabels = (s: HiloStats): string[] => s.scores.map((_, i) => String(i * 20))

/** The scores split in two series, the usual range picked out. */
export function scoreSeries(s: HiloStats): { usual: (number | null)[]; other: (number | null)[] } {
  const inUsual = (i: number) => s.usual !== null && i >= s.usual.from && i <= s.usual.to
  return { usual: s.scores.map((n, i) => (inUsual(i) ? n : null)), other: s.scores.map((n, i) => (inUsual(i) ? null : n)) }
}

export function barRows(s: HiloStats): { label: string; value: string }[] {
  const v = (n: number | null) => (n === null ? '–' : String(n))
  return [
    { label: 'Highest HIGH you set', value: v(s.bars.highestHigh) },
    { label: 'Lowest LOW you set', value: v(s.bars.lowestLow) },
    { label: 'Your usual HIGH', value: v(s.bars.usualHigh) },
    { label: 'Your usual LOW', value: v(s.bars.usualLow) },
  ]
}
