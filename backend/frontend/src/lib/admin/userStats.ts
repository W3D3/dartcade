// The admin users page's header: `GET /api/admin/users/stats` and how its numbers read.
import { api, type AdminUserStats } from '$lib/api'
import type { Granularity } from '$lib/admin/activity'

export type { AdminUserStats }

export const STATS_RANGES = [30, 90, 365, 0] as const
export type StatsRange = (typeof STATS_RANGES)[number]

export const statsRangeLabel = (r: StatsRange): string => (r === 0 ? 'All time' : r === 365 ? '1 year' : `${r} days`)

/** The signup bars' buckets: days up to 90 days, then weeks, months for all of it. */
export const statsGranularity = (r: StatsRange): Granularity => (r === 0 ? 'month' : r === 365 ? 'week' : 'day')

export async function loadUserStats(days: StatsRange): Promise<AdminUserStats | null> {
  const res = await api.GET('/api/admin/users/stats', { params: { query: { days } } })
  return res.data ?? null
}

const DAY_MS = 86_400_000

/** The number of accounts at the end of each UTC day of `growth`, oldest first, with the day's midnight. */
export function totalsPerDay(growth: AdminUserStats['growth'], generatedAt: string): { day: Date; total: number }[] {
  const today = Math.floor(new Date(generatedAt).getTime() / DAY_MS) * DAY_MS
  let total = growth.before
  return growth.perDay.map((n, i) => {
    total += n
    return { day: new Date(today - (growth.perDay.length - 1 - i) * DAY_MS), total }
  })
}
