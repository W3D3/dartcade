// The 121 Checkout stats page's wording (Stats-121.dc.html): its row of numbers, the bands' names,
// the darts chart's columns and the doubles list, from GET /api/stats/p121.
import type { P121Stats } from '$lib/api'
import { dayMonth, plural } from '$lib/fmt'
import type { ModeTile } from './modes'
import type { BarItem } from './view'
import { pct } from './trend'

export function p121Tiles(s: P121Stats): ModeTile[] {
  return [
    {
      label: 'Highest target',
      value: s.highest ? String(s.highest.target) : '–',
      sub: s.highest ? `reached · ${dayMonth(new Date(s.highest.finishedAt))}` : 'reached',
    },
    { label: 'Checkout rate', value: pct(s.tries ? s.made / s.tries : null), sub: `${s.made} of ${plural(s.tries, 'target')}` },
    {
      label: 'Darts per checkout',
      value: s.dartsPerCheckout === null ? '–' : s.dartsPerCheckout.toFixed(1),
      sub: s.dartsAllowed === null ? 'average' : `average of ${s.dartsAllowed} allowed`,
    },
    { label: 'Best streak', value: s.bestRun ? String(s.bestRun.length) : '–', sub: 'checkouts in a row' },
  ]
}

/** "121–", "146+": a band by its first target, the open-ended last one with a plus. */
export const bandName = (b: P121Stats['bands'][number]): string => (b.to === null ? `${b.from}+` : `${b.from}–`)

/** The darts chart's columns: every count from the fewest darts used to the darts allowed, gaps at 0. */
export function dartColumns(s: P121Stats): { darts: number; count: number }[] {
  if (s.darts.length === 0) return []
  const lo = s.darts[0].darts
  const hi = Math.max(s.dartsAllowed ?? 0, s.darts[s.darts.length - 1].darts)
  return Array.from({ length: hi - lo + 1 }, (_, i) => ({ darts: lo + i, count: s.darts.find(d => d.darts === lo + i)?.count ?? 0 }))
}

export function doubleItems(s: P121Stats): BarItem[] {
  const most = s.doubles[0]?.count ?? 1
  return s.doubles.map((d, i) => ({ key: d.label, name: d.label, fill: d.count / most, value: String(d.count), bright: i === 0 }))
}
