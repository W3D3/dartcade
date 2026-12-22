import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from './schema.js'
import { openTestSchema } from './testSchema.js'
import { onlineSeries, recordOnline, rollUpOnline, RAW_DAYS, HOURLY_DAYS } from './onlineSamples.js'

const NOW = Date.UTC(2026, 10, 15, 12, 30, 0)
const MIN = 60_000
const HOUR = 3_600_000
const DAY = 86_400_000

describe.skipIf(!process.env.TEST_DATABASE_URL)('online samples', { timeout: 20_000 }, () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('online_samples_test'))
  })
  afterAll(async () => {
    await close()
  })
  beforeEach(async () => {
    await db.deleteFrom('online_samples').execute()
    await db.deleteFrom('online_hourly').execute()
  })

  const counts = (online: number, inGame = 0, bridges = 0) => ({ online, inGame, bridges })

  it('keeps one sample per minute', async () => {
    await recordOnline(db, counts(3), NOW)
    await recordOnline(db, counts(9), NOW + 20_000)
    const rows = await db.selectFrom('online_samples').selectAll().execute()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ online: 3, sampled_at: new Date(Math.floor(NOW / MIN) * MIN) })
  })

  it('rolls old minutes into hours, keeps recent ones and repeats without change', async () => {
    const old = NOW - (RAW_DAYS + 2) * DAY
    const hour = Math.floor(old / HOUR) * HOUR
    for (const [i, online] of [2, 6, 4].entries()) await recordOnline(db, counts(online, online * 2), hour + i * MIN)
    await recordOnline(db, counts(5), NOW - DAY)
    await rollUpOnline(db, NOW)
    const snapshot = async () => ({
      raw: (await db.selectFrom('online_samples').select('online').execute()).map(r => r.online),
      hourly: await db.selectFrom('online_hourly').selectAll().execute(),
    })
    const first = await snapshot()
    expect(first.raw).toEqual([5])
    expect(first.hourly).toEqual([
      { hour: new Date(hour), samples: 3, online_min: 2, online_avg: 4, online_max: 6, in_game_avg: 8, in_game_max: 12 },
    ])
    await rollUpOnline(db, NOW)
    expect(await snapshot()).toEqual(first)
  })

  it('drops hourly rows past two years', async () => {
    await db
      .insertInto('online_hourly')
      .values([
        {
          hour: new Date(NOW - (HOURLY_DAYS + 1) * DAY),
          samples: 60,
          online_min: 1,
          online_avg: 1,
          online_max: 1,
          in_game_avg: 0,
          in_game_max: 0,
        },
        {
          hour: new Date(NOW - 30 * DAY),
          samples: 60,
          online_min: 1,
          online_avg: 1,
          online_max: 1,
          in_game_avg: 0,
          in_game_max: 0,
        },
      ])
      .execute()
    await rollUpOnline(db, NOW)
    expect(await db.selectFrom('online_hourly').select('hour').execute()).toHaveLength(1)
  })

  it('buckets minutes and hours together, weighing the average by samples', async () => {
    const day = Math.floor(NOW / DAY) * DAY
    // a rolled-up hour of 60 samples averaging 10, and two minutes of 40 and 20 on the same UTC day
    await db
      .insertInto('online_hourly')
      .values({
        hour: new Date(day),
        samples: 60,
        online_min: 4,
        online_avg: 10,
        online_max: 16,
        in_game_avg: 2,
        in_game_max: 5,
      })
      .execute()
    await recordOnline(db, counts(40, 8), day + 5 * HOUR)
    await recordOnline(db, counts(20, 4), day + 5 * HOUR + MIN)
    await recordOnline(db, counts(7), day - 3 * HOUR)
    const out = await onlineSeries(db, new Date(day - DAY), new Date(day + DAY), 'day')
    expect(out.buckets.map(b => b.at)).toEqual([new Date(day - DAY).toISOString(), new Date(day).toISOString()])
    expect(out.buckets[1]).toMatchObject({ samples: 62, onlineMin: 4, onlineMax: 40, onlineAvg: 10.6, inGameMax: 8 })
    expect(out.peak).toEqual({ online: 40, at: new Date(day + 5 * HOUR).toISOString() })
    expect(out.peakInGame).toEqual({ inGame: 8, at: new Date(day + 5 * HOUR).toISOString() })
  })

  it('starts weeks on Monday', async () => {
    const monday = Date.UTC(2026, 10, 9)
    await recordOnline(db, counts(1), monday + 6 * DAY + HOUR)
    await recordOnline(db, counts(3), monday + 7 * DAY + HOUR)
    const out = await onlineSeries(db, new Date(monday), new Date(monday + 14 * DAY), 'week')
    expect(out.buckets.map(b => [b.at, b.onlineMax])).toEqual([
      [new Date(monday).toISOString(), 1],
      [new Date(monday + 7 * DAY).toISOString(), 3],
    ])
  })

  it('has no peak without samples', async () => {
    expect(await onlineSeries(db, new Date(NOW - DAY), new Date(NOW), 'hour')).toEqual({ buckets: [], peak: null, peakInGame: null })
  })
})
