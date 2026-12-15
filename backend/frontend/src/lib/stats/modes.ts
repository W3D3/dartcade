// Stats' mode tabs (Stats-Cricket.dc.html and its siblings): each mode's page, and the period its
// link keeps. X01's page also takes ranges of legs; the other modes only periods of days.
import { hrefs } from '$lib/routes'
import type { StatsPeriod, StatsRange } from '$lib/api'
import { GAME_NAMES } from '$shared/gameNames'
import type { StatsMode } from '$shared/statsModes'

export const PERIODS: { id: StatsPeriod; label: string }[] = [
  { id: 'days30', label: '30 days' },
  { id: 'days90', label: '90 days' },
  { id: 'all', label: 'All time' },
]
export const PERIOD_IDS = PERIODS.map(p => p.id)
export const DEFAULT_PERIOD: StatsPeriod = 'days30'
const X01_DEFAULT: StatsRange = 'legs50'

const isPeriod = (range: StatsRange): range is StatsPeriod => PERIOD_IDS.some(p => p === range)

/** The period a range of legs counts games over in the mode tabs: all time. */
export const periodOf = (range: StatsRange): StatsPeriod => (isPeriod(range) ? range : 'all')

/** A mode's page on the range now shown, which X01's page keeps as is and the others as a period
 *  (a range of legs means nothing to them); a page's default range leaves the URL bare. */
export function modeHref(mode: StatsMode, range: StatsRange): string {
  if (mode === 'x01') return hrefs.stats('x01', range === X01_DEFAULT ? undefined : `range=${range}`)
  return hrefs.stats(mode, isPeriod(range) && range !== DEFAULT_PERIOD ? `range=${range}` : undefined)
}

/** One cell of a mode page's row of numbers (ModeTiles.svelte). */
export type ModeTile = { label: string; value: string; sub: string }

export const modeName = (mode: StatsMode): string => GAME_NAMES[mode].title
