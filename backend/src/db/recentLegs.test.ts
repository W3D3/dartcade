import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from './schema.js'
import { openTestSchema } from './testSchema.js'
import { recentX01Average, recentX01Averages, recentX01Legs, x01LegsBackfill } from './ranked.js'
import { insertUsers } from '../test/fixtures.js'

describe.skipIf(!process.env.TEST_DATABASE_URL)('the last 100 X01 legs', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  let n = 0

  /** A finished X01 game `daysAgo`, `user` in seat 0 throwing `legs` legs of 15 darts for `points` each; with `bot`, a bot in seat 1 throwing 180s. */
  async function played(
    user: string,
    legs: number,
    points: number,
    { daysAgo = 1, gameId = 'x01', bot = false, config = {} }: { daysAgo?: number; gameId?: string; bot?: boolean; config?: object } = {},
  ): Promise<string> {
    const id = `g${++n}`
    await db
      .insertInto('game_sessions')
      .values({
        id,
        owner_user_id: null,
        board_db_id: null,
        game_id: gameId,
        config: JSON.stringify(config),
        status: 'finished',
        // n keeps games of the same day in order
        finished_at: new Date(Date.now() - daysAgo * 86_400_000 + n * 1000),
      })
      .execute()
    await db
      .insertInto('game_players')
      .values({
        session_id: id,
        seat: 0,
        name: user,
        user_id: user,
        placement: 1,
        stats: JSON.stringify({ dartsThrown: legs * 15 }),
        throw_position: 0,
        controller_user_id: user,
        board_db_id: null,
        bot_level: null,
      })
      .execute()
    if (bot)
      await db
        .insertInto('game_players')
        .values({
          session_id: id,
          seat: 1,
          name: 'Bot',
          user_id: null,
          placement: 2,
          stats: '{}',
          throw_position: 1,
          controller_user_id: user,
          board_db_id: null,
          bot_level: 5,
          bot_speed: 'normal',
        })
        .execute()
    await db
      .insertInto('x01_legs')
      .values(Array.from({ length: legs }, (_, leg) => ({ session_id: id, seat: 0, leg, darts: 15, points, tries: 2, checkout: null })))
      .execute()
    if (bot)
      await db
        .insertInto('x01_legs')
        .values(
          Array.from({ length: legs }, (_, leg) => ({ session_id: id, seat: 1, leg, darts: 15, points: 900, tries: 0, checkout: null })),
        )
        .execute()
    return id
  }

  // 15 darts for `points`: a 3-dart average of points / 5
  const avg = (points: number) => points / 5

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('recent_legs_test'))
  })
  afterAll(async () => {
    await close()
  })
  beforeEach(async () => {
    await db.deleteFrom('game_sessions').execute()
    await db.deleteFrom('user').execute()
    await insertUsers(db, ['ann', 'ben', 'cal'])
  })

  it('covers exactly the newest 100 legs, darts-weighted, each leg of a match on its own', async () => {
    await played('ann', 10, 250, { daysAgo: 9 })
    await played('ann', 95, 300, { daysAgo: 5 })
    await played('ann', 5, 400, { daysAgo: 1 })
    const { average, legs } = await recentX01Average(db, 'ann')
    expect(legs).toBe(100)
    // 5 legs at 400 and 95 at 300: the 10 oldest legs at 250 are out
    expect(average).toBeCloseTo(((5 * 400 + 95 * 300) / (100 * 15)) * 3, 10)
  })

  it('a player with fewer legs gets those, and one without a leg none', async () => {
    await played('ann', 37, 300)
    expect(await recentX01Average(db, 'ann')).toEqual({ average: avg(300), legs: 37 })
    expect(await recentX01Average(db, 'ben')).toEqual({ average: null, legs: 0 })
  })

  it('keeps old legs: a player who stops playing keeps the same average', async () => {
    await played('ann', 20, 300, { daysAgo: 400 })
    await played('ann', 20, 200, { daysAgo: 200 })
    expect(await recentX01Average(db, 'ann')).toEqual({ average: avg(250), legs: 40 })
  })

  it("leaves out invalidated, handicapped and other games, and counts a game against a bot without the bot's legs", async () => {
    await played('ann', 10, 300, { bot: true })
    const invalid = await played('ann', 10, 100)
    await db.updateTable('game_sessions').set({ invalidated_at: new Date() }).where('id', '=', invalid).execute()
    await played('ann', 10, 100, { config: { handicaps: {} } })
    await played('ann', 10, 100, { gameId: 'cricket' })
    expect(await recentX01Average(db, 'ann')).toEqual({ average: avg(300), legs: 10 })
  })

  it('counts up to a time when asked (the coach grades as of the game)', async () => {
    await played('ann', 10, 200, { daysAgo: 10 })
    await played('ann', 10, 400, { daysAgo: 1 })
    expect(await recentX01Average(db, 'ann', new Date(Date.now() - 5 * 86_400_000))).toEqual({ average: avg(200), legs: 10 })
  })

  it('says nothing while the backfill may still owe a player legs, and the full answer once it is done', async () => {
    await played('ann', 120, 300, { daysAgo: 1 })
    const old = await played('ann', 1, 100, { daysAgo: 9 })
    const missing = await played('ben', 1, 100, { daysAgo: 9 })
    await played('ben', 5, 300, { daysAgo: 1 })
    await db.deleteFrom('x01_legs').where('session_id', 'in', [old, missing]).execute()
    // Ann's last 100 legs are all newer than her unwritten game; Ben has fewer than 100, so his could be among them
    expect(await recentX01Average(db, 'ann')).toEqual({ average: avg(300), legs: 100 })
    expect(await recentX01Average(db, 'ben')).toEqual({ average: null, legs: null })
    x01LegsBackfill.done = true
    try {
      expect(await recentX01Average(db, 'ben')).toEqual({ average: avg(300), legs: 5 })
    } finally {
      x01LegsBackfill.done = false
    }
  })

  it('answers several players in one call, newest legs first', async () => {
    await played('ann', 2, 300, { daysAgo: 3 })
    await played('ann', 1, 400, { daysAgo: 1 })
    await played('ben', 3, 200)
    const all = await recentX01Averages(db, ['ann', 'ben', 'cal'])
    expect(all.get('ann')?.legs).toBe(3)
    expect(all.get('ann')?.average).toBeCloseTo(avg(1000 / 3), 10)
    expect(all.get('ben')).toEqual({ average: avg(200), legs: 3 })
    expect(all.get('cal')).toEqual({ average: null, legs: 0 })
    expect((await recentX01Legs(db, ['ann'], 10)).get('ann')?.map(l => l.points)).toEqual([400, 300, 300])
  })
})
