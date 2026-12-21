// The Activity page's Users online card: the series from `GET /api/admin/activity/online` and how its numbers read.
import { api, type AdminActivityOnline } from '$lib/api'
import { bucketName, bucketTick, defaultGranularity, formatCount, GRANULARITIES, type Granularity, type Range } from '$lib/admin/activity'

export type { AdminActivityOnline }
export type OnlineBucket = AdminActivityOnline['buckets'][number]

/** The samples are a minute apart, so unlike the page's per-day charts this one can also go by the hour. */
export type OnlineGranularity = 'hour' | Granularity

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000

/** Hours up to 30 days (720 points); 90 days of hours would pass the server's limit on points. */
const hourly = (days: Range): boolean => days > 0 && days <= 30
export const onlineGranularities = (days: Range): OnlineGranularity[] => (hourly(days) ? ['hour', ...GRANULARITIES] : GRANULARITIES)
export const defaultOnlineGranularity = (days: Range): OnlineGranularity => (hourly(days) ? 'hour' : defaultGranularity(days))

// Hours read in the viewer's own time: an hour bucket is the same hour in every whole-hour time zone
const time = (d: Date): string => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

/** The x-axis label of a bucket starting at `start`: "5 Nov, 14:00" for an hour, else as the page's charts. */
export const onlineTick = (start: Date, g: OnlineGranularity): string =>
  g === 'hour' ? `${start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${time(start)}` : bucketTick({ start }, g)

/** What the tooltip and the drill-down call a bucket: "Thu 5 Nov, 14:00–15:00" for an hour. */
export const onlineName = (start: Date, g: OnlineGranularity): string =>
  g === 'hour'
    ? `${start.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time(start)}–${time(new Date(start.getTime() + HOUR_MS))}`
    : bucketName({ start }, g)

/** All time reaches back as far as the samples are kept (two years), asked as three. */
const ALL_DAYS = 1095

export async function loadOnline(days: Range, granularity: OnlineGranularity, now = Date.now()): Promise<AdminActivityOnline | null> {
  const from = new Date(now - (days || ALL_DAYS) * DAY_MS).toISOString()
  // A minute past now, so the sample taken this minute is in
  const to = new Date(now + 60_000).toISOString()
  const res = await api.GET('/api/admin/activity/online', { params: { query: { from, to, granularity } } })
  return res.data ?? null
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  }) + ' UTC'

/** "Peak 128 · Sat 14 Nov, 20:41 UTC", or null without samples. */
export const peakLine = (peak: AdminActivityOnline['peak']): string | null =>
  peak ? `Peak ${formatCount(peak.online)} · ${when(peak.at)}` : null

/** "Most playing 41 · Sat 14 Nov, 20:41 UTC", or null without samples. */
export const peakInGameLine = (peak: AdminActivityOnline['peakInGame']): string | null =>
  peak ? `Most playing ${formatCount(peak.inGame)} · ${when(peak.at)}` : null

/** An average to one decimal, without a trailing ".0". */
export const avgText = (n: number): string => (Number.isInteger(n) ? formatCount(n) : n.toFixed(1))

/** A bucket's numbers as the tooltip and the drill-down read them. */
export const onlineSummary = (b: OnlineBucket): string =>
  `online: most ${formatCount(b.onlineMax)}, avg ${avgText(b.onlineAvg)}, low ${formatCount(b.onlineMin)}; playing: most ${formatCount(b.inGameMax)}, avg ${avgText(b.inGameAvg)}`
