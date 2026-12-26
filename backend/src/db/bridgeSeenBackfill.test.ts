import { readFileSync } from 'node:fs'
import { sql, type Kysely } from 'kysely'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Database } from './schema.js'
import { openTestSchema } from './testSchema.js'
import { insertBoard, insertUsers } from '../test/fixtures.js'

const backfill = readFileSync(new URL('./migrations/108_backfill_bridge_seen_at.sql', import.meta.url), 'utf8')

describe.skipIf(!process.env.TEST_DATABASE_URL)('bridge_seen_at backfill (migration 108)', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('bridge_seen_backfill_test'))
    await insertUsers(db, ['u1'])
  })
  afterAll(async () => {
    await close()
  })

  it('dates a board from its last bridge event, keeps a seen time, leaves a board with no event null', async () => {
    const kept = new Date('2026-12-01T00:00:00Z')
    await insertBoard(db, { id: 'old', owner_user_id: 'u1' })
    await insertBoard(db, { id: 'seen', owner_user_id: 'u1' })
    await db.updateTable('boards').set({ bridge_seen_at: kept }).where('id', '=', 'seen').execute()
    await insertBoard(db, { id: 'never', owner_user_id: 'u1' })
    for (const [board, at] of [
      ['old', '2026-10-01T00:00:00Z'],
      ['old', '2026-11-01T00:00:00Z'],
      ['seen', '2026-09-01T00:00:00Z'],
    ] as const) {
      await sql`INSERT INTO bridge_events (bridge_id, boot_id, seq, board_id, recv_wall, kind, data, inserted_at)
        VALUES ('b', ${board + at}, 1, ${board}, ${at}, 'dart.detected', '{}', ${at})`.execute(db)
    }

    await sql.raw(backfill).execute(db)

    const seen = Object.fromEntries(
      (await db.selectFrom('boards').select(['id', 'bridge_seen_at']).execute()).map(b => [b.id, b.bridge_seen_at]),
    )
    expect(seen.old).toEqual(new Date('2026-11-01T00:00:00Z'))
    expect(seen.seen).toEqual(kept)
    expect(seen.never).toBeNull()
  })
})
