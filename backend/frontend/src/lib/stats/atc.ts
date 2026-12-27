// The Around the Clock stats page's wording (Stats-ATC.dc.html): its row of numbers, the darts per
// target chart's picked-out bars, the best game's chips and where the misses land, from
// GET /api/stats/atc. Targets are 1–20 and 25 for the bull.
import type { AtcStats } from '$lib/api'
import { dayMonth, plural } from '$lib/fmt'
import type { ModeTile } from './modes'
import type { BarItem } from './view'
import { pct } from './trend'

const BULL = 25
export const targetName = (t: number): string => (t === BULL ? 'Bull' : String(t))
const one = (n: number | null) => (n === null ? '–' : n.toFixed(1))
/** Best and average finish are about complete games only; a game still open has none. */
const NO_FINISH = 'Finish a game to see this'
const day = (iso: string) => dayMonth(new Date(iso))

export function atcTiles(s: AtcStats): ModeTile[] {
  return [
    {
      label: 'Best finish',
      value: s.bestFinish ? String(s.bestFinish.darts) : '–',
      sub: s.bestFinish ? `darts · ${day(s.bestFinish.finishedAt)}` : NO_FINISH,
    },
    {
      label: 'Average finish',
      value: s.averageFinish === null ? '–' : String(Math.round(s.averageFinish)),
      sub: s.finished ? `darts · ${plural(s.finished, 'game')}` : NO_FINISH,
    },
    { label: 'Hit rate', value: pct(s.darts ? s.hits / s.darts : null), sub: `${plural(s.hits, 'target')} in ${plural(s.darts, 'dart')}` },
    {
      label: 'First-dart streak',
      value: s.streak ? String(s.streak.length) : '–',
      sub: s.streak ? `targets in a row · ${targetName(s.streak.from)} → ${targetName(s.streak.to)}` : 'targets in a row',
    },
  ]
}

/** The darts per target chart's two series: the hardest and easiest target picked out (with their values written), the rest dimmed. */
export function targetSeries(s: AtcStats): { picked: (number | null)[]; rest: (number | null)[] } {
  const known = s.targets.flatMap(t => (t.darts === null ? [] : [t.darts]))
  const lo = Math.min(...known)
  const hi = Math.max(...known)
  const picked = (v: number | null) => v !== null && known.length > 1 && (v === lo || v === hi)
  return {
    picked: s.targets.map(t => (picked(t.darts) ? t.darts : null)),
    rest: s.targets.map(t => (picked(t.darts) ? null : t.darts)),
  }
}

export type ChipTone = 'first' | 'few' | 'many' | 'skipped'
/** A best game chip's look: first dart, 2–3 darts, 4 or more, or skipped by a multiplier. */
export const chipTone = (darts: number): ChipTone => (darts === 0 ? 'skipped' : darts === 1 ? 'first' : darts <= 3 ? 'few' : 'many')
export const chipLabel = (darts: number): string => (darts === 0 ? 'skipped' : plural(darts, 'dart'))

export function missRows(m: AtcStats['misses']): BarItem[] {
  const total = m.left + m.right + m.other
  const share = (n: number) => (total ? n / total : 0)
  const rows: [string, string, number][] = [
    ['left', 'Left neighbour (anticlockwise)', m.left],
    ['right', 'Right neighbour (clockwise)', m.right],
    ['other', 'Somewhere else', m.other],
  ]
  return rows.map(([key, name, n], i) => ({
    key,
    name,
    fill: share(n),
    value: pct(share(n)),
    detail: `${n} of ${total} misses`,
    bright: i === 0,
  }))
}

/** Which way the misses at a number lean, to its left or right neighbour; null without misses on either. */
export function driftLine(m: AtcStats['misses']): string | null {
  if (m.left === m.right) return m.left === 0 ? null : 'Your misses land on either neighbour of a number equally often.'
  return m.left > m.right
    ? 'You drift anticlockwise: more of your misses land on the neighbour to the left of a number than to its right.'
    : 'You drift clockwise: more of your misses land on the neighbour to the right of a number than to its left.'
}

/** The chart averages every target reached, in finished and unfinished games alike, so it counts those. */
export const finishNote = (s: AtcStats): string =>
  s.overall === null ? '' : `Average over ${plural(sumTries(s), 'target')} reached · dashed line = ${one(s.overall)} overall`
const sumTries = (s: AtcStats) => s.targets.reduce((n, t) => n + t.tries, 0)
