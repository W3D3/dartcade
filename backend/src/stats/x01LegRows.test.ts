import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { x01LegsBackfill } from '../db/ranked.js'
import { DETAIL_VERSION } from '../history/detail.js'
import { insertUsers } from '../test/fixtures.js'
import { backfillX01Legs } from './x01LegRows.js'

const T20 = {
  index: 0,
  segment: { name: 'T20', number: 20, multiplier: 3, bed: 'Triple' },
  coords: null,
  source: 'manual',
  corrected: false,
  thrownAt: '',
}
/** A stored X01 detail: `legs` legs in which seat 0 threw one 180 from 501. */
const detail = (legs: number) => ({
  mode: 'x01',
  legs: Array.from({ length: legs }, (_, leg) => ({
    leg,
    starter: 0,
    winner: null,
    visits: [{ visit: 0, seat: 0, committedAt: '', darts: [T20, T20, T20], scored: 180, remaining: 321, bust: false }],
  })),
})

describe.skipIf(!process.env.TEST_DATABASE_URL)('x01 legs backfill', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  let n = 0
  const info: { message: string; fields: object }[] = []
  const quiet = () => {}

  /** A finished X01 game of ann's `daysAgo`, its detail stored (`legs` legs) or not (null). */
  async function game(daysAgo: number, legs: number | null): Promise<string> {
    const id = `g${++n}`
    await db
      .insertInto('game_sessions')
      .values({
        id,
        owner_user_id: null,
        board_db_id: null,
        game_id: 'x01',
        config: '{}',
        status: 'finished',
        finished_at: new Date(Date.now() - daysAgo * 86_400_000),
      })
      .execute()
    await db
      .insertInto('game_players')
      .values({
        session_id: id,
        seat: 0,
        name: 'Ann',
        user_id: 'ann',
        placement: 1,
        stats: JSON.stringify({ dartsThrown: 3 }),
        throw_position: 0,
        controller_user_id: 'ann',
        board_db_id: null,
        bot_level: null,
      })
      .execute()
    if (legs !== null)
      await db
        .insertInto('game_details')
        .values({ session_id: id, version: `1.${DETAIL_VERSION}`, detail: JSON.stringify(detail(legs)), stats: '{}' })
        .execute()
    return id
  }

  const legsOf = async (id: string) => (await db.selectFrom('x01_legs').selectAll().where('session_id', '=', id).execute()).length

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('x01_legs_backfill_test'))
  })
  afterAll(async () => {
    await close()
  })
  beforeEach(async () => {
    await db.deleteFrom('game_sessions').execute()
    await db.deleteFrom('user').execute()
    await insertUsers(db, ['ann'])
    info.length = 0
    x01LegsBackfill.done = false
  })
  afterEach(() => {
    x01LegsBackfill.done = false
  })

  it('writes every game in batches, leaves games already written alone, and marks itself done', async () => {
    const ids = [await game(5, 2), await game(4, 1), await game(3, 3), await game(2, 1), await game(1, 2)]
    // A restart after the newest game was written: its rows stay as they are
    await db
      .insertInto('x01_legs')
      .values({ session_id: ids[4], seat: 0, leg: 0, darts: 9, points: 99, tries: 0, checkout: null })
      .execute()
    const result = await backfillX01Legs(db, quiet, (message, fields) => info.push({ message, fields }), 2)
    expect(result).toEqual({ games: 4, failed: 0 })
    expect(await Promise.all(ids.map(legsOf))).toEqual([2, 1, 3, 1, 1])
    expect(x01LegsBackfill.done).toBe(true)
    // One line per full batch, with counts only
    expect(info).toEqual([
      { message: 'x01 legs backfill', fields: { games: 2, failed: 0 } },
      { message: 'x01 legs backfill', fields: { games: 4, failed: 0 } },
    ])
  })

  it('is a no-op when run again', async () => {
    await game(2, 2)
    await game(1, 1)
    await backfillX01Legs(db, quiet, quiet, 1)
    expect(await backfillX01Legs(db, quiet, quiet, 1)).toEqual({ games: 0, failed: 0 })
    expect(await db.selectFrom('x01_legs').select(db.fn.countAll<string>().as('n')).executeTakeFirstOrThrow()).toEqual({ n: '3' })
  })

  it('passes a game that writes nothing instead of retrying it forever', async () => {
    // No stored detail and no input log: its replay has no legs
    const empty = await game(3, null)
    const after = await game(1, 2)
    const before = await game(5, 1)
    expect(await backfillX01Legs(db, quiet, quiet, 1)).toEqual({ games: 3, failed: 0 })
    expect([await legsOf(after), await legsOf(empty), await legsOf(before)]).toEqual([2, 0, 1])
  })
})
