// The admin Activity page's "Users online": one count a minute, kept as such for RAW_DAYS, then as one row
// per hour for HOURLY_DAYS. Counts only, so there is no history of any one account. One backend runs per
// database (index.ts takes an instance lock), so a sample is the whole platform; no summing across instances.
import { sql, type Kysely } from 'kysely'
import type { Database } from './schema.js'

export const SAMPLE_EVERY_MS = 60_000
export const RAW_DAYS = 14
export const HOURLY_DAYS = 730
const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000

export type OnlineCounts = { online: number; inGame: number; bridges: number }

/** Stores `counts` for the minute `at` is in; a second call in the same minute changes nothing. */
export async function recordOnline(db: Kysely<Database>, counts: OnlineCounts, at: number): Promise<void> {
  await db
    .insertInto('online_samples')
    .values({
      sampled_at: new Date(Math.floor(at / SAMPLE_EVERY_MS) * SAMPLE_EVERY_MS),
      online: counts.online,
      in_game: counts.inGame,
      bridges: counts.bridges,
    })
    .onConflict(oc => oc.column('sampled_at').doNothing())
    .execute()
}

/** Rolls the minute rows older than RAW_DAYS (whole hours only) into hourly rows, then drops them and the hourly rows past HOURLY_DAYS. Safe to repeat. */
export async function rollUpOnline(db: Kysely<Database>, now: number): Promise<void> {
  const cut = new Date(Math.floor((now - RAW_DAYS * DAY_MS) / HOUR_MS) * HOUR_MS)
  await db.transaction().execute(async trx => {
    await sql`
      insert into online_hourly (hour, samples, online_min, online_avg, online_max, in_game_avg, in_game_max)
      select date_trunc('hour', sampled_at), count(*), min(online), avg(online), max(online), avg(in_game), max(in_game)
      from online_samples where sampled_at < ${cut} group by 1
      on conflict (hour) do nothing`.execute(trx)
    await trx.deleteFrom('online_samples').where('sampled_at', '<', cut).execute()
    await trx
      .deleteFrom('online_hourly')
      .where('hour', '<', new Date(now - HOURLY_DAYS * DAY_MS))
      .execute()
  })
}

export const ONLINE_GRANULARITIES = ['hour', 'day', 'week', 'month'] as const
export type OnlineGranularity = (typeof ONLINE_GRANULARITIES)[number]

/** Most points one answer may hold: three years of days. */
export const MAX_ONLINE_BUCKETS = 1100
const APPROX_MS: Record<OnlineGranularity, number> = { hour: HOUR_MS, day: DAY_MS, week: 7 * DAY_MS, month: 28 * DAY_MS }
export const onlineBucketCount = (from: Date, to: Date, g: OnlineGranularity): number =>
  Math.ceil((to.getTime() - from.getTime()) / APPROX_MS[g])

export type OnlineBucket = {
  at: string
  samples: number
  onlineMin: number
  onlineAvg: number
  onlineMax: number
  inGameAvg: number
  inGameMax: number
}
export type OnlineSeries = {
  buckets: OnlineBucket[]
  peak: { online: number; at: string } | null
  peakInGame: { inGame: number; at: string } | null
}

// Minute rows and hourly rows as one list of (when, samples, min, avg, max, game avg, game max); the
// average of a bucket weighs each row by its samples. The two tables never hold the same hour.
const rows = (from: Date, to: Date) => sql`(
  select sampled_at as at, 1 as n, online as lo, online::float8 as avg, online as hi, in_game::float8 as g_avg, in_game as g_hi
  from online_samples where sampled_at >= ${from} and sampled_at < ${to}
  union all
  select hour, samples, online_min, online_avg, online_max, in_game_avg, in_game_max
  from online_hourly where hour >= ${from} and hour < ${to}
) r`

/** Min, average and peak of accounts online per `g` bucket (UTC; weeks start on Monday) between `from` and `to`, and the busiest moment. */
export async function onlineSeries(db: Kysely<Database>, from: Date, to: Date, g: OnlineGranularity): Promise<OnlineSeries> {
  const bucket = sql`date_trunc(${sql.lit(g)}, at at time zone 'UTC') at time zone 'UTC'`
  const [buckets, peak, peakGame] = await Promise.all([
    sql<{ at: Date; samples: string; lo: number; avg: number; hi: number; g_avg: number; g_hi: number }>`
      select ${bucket} as at, sum(n) as samples, min(lo) as lo, sum(avg * n) / sum(n) as avg, max(hi) as hi,
        sum(g_avg * n) / sum(n) as g_avg, max(g_hi) as g_hi
      from ${rows(from, to)} group by 1 order by 1`.execute(db),
    sql<{ at: Date; hi: number }>`select at, hi from ${rows(from, to)} order by hi desc, at asc limit 1`.execute(db),
    sql<{ at: Date; hi: number }>`select at, g_hi as hi from ${rows(from, to)} order by g_hi desc, at asc limit 1`.execute(db),
  ])
  return {
    buckets: buckets.rows.map(r => ({
      at: r.at.toISOString(),
      samples: Number(r.samples),
      onlineMin: r.lo,
      onlineAvg: Math.round(r.avg * 10) / 10,
      onlineMax: r.hi,
      inGameAvg: Math.round(r.g_avg * 10) / 10,
      inGameMax: r.g_hi,
    })),
    peak: peak.rows[0] ? { online: peak.rows[0].hi, at: peak.rows[0].at.toISOString() } : null,
    peakInGame: peakGame.rows[0] ? { inGame: peakGame.rows[0].hi, at: peakGame.rows[0].at.toISOString() } : null,
  }
}

/** The most bridges connected in each hour from `from` on (minute samples only, so at most RAW_DAYS back), oldest first. */
export async function bridgesPerHour(db: Kysely<Database>, from: Date): Promise<{ at: string; bridges: number }[]> {
  const rows = await sql<{ at: Date; bridges: number }>`
    select date_trunc('hour', sampled_at) as at, max(bridges) as bridges
    from online_samples where sampled_at >= ${from} and bridges is not null group by 1 order by 1`.execute(db)
  return rows.rows.map(r => ({ at: r.at.toISOString(), bridges: r.bridges }))
}
