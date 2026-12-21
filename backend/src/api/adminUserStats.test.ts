import { useDbSingleton } from '../test/db.js'
import '../test/authByHeader.js'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { sql, type Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { createFastify } from './fastify.js'
import { adminUsersApiPlugin, STATS_CACHE_MS } from './adminUsers.js'
import { userStats } from '../db/adminUsers.js'
import { insertUsers } from '../test/fixtures.js'

const NOW = Date.parse('2026-12-21T12:00:00Z')
const HOUR = 3_600_000
const DAY = 24 * HOUR

describe.skipIf(!process.env.TEST_DATABASE_URL)('admin user stats', { timeout: 20_000 }, () => {
  let db: Kysely<Database>
  let close: () => Promise<void>

  async function made(id: string, at: string, rest: { verified?: boolean; seen?: number; login?: number } = {}) {
    await insertUsers(db, [{ id, name: id, emailVerified: rest.verified ?? false, role: id === 'admin' ? 'admin' : undefined }])
    await sql`update "user" set "createdAt" = ${new Date(at)},
      last_seen_at = ${rest.seen === undefined ? null : new Date(NOW - rest.seen)},
      last_login_at = ${rest.login === undefined ? null : new Date(NOW - rest.login)}
      where id = ${id}`.execute(db)
  }

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('admin_user_stats_test'))
    useDbSingleton(db)
    await made('admin', '2026-06-01T10:00:00Z')
    await made('a', '2026-12-21T06:00:00Z', { verified: true, seen: 2 * HOUR })
    await made('b', '2026-12-20T08:00:00Z')
    await made('c', '2026-12-10T09:00:00Z', { verified: true, login: 3 * DAY })
    await made('d', '2026-11-01T09:00:00Z', { seen: 20 * DAY, login: 40 * DAY })
  })
  afterAll(async () => {
    await close()
  })

  it('counts signups and active accounts in rolling windows against the span before', async () => {
    const s = await userStats(db, 30, NOW)
    expect(s.total).toBe(5)
    expect(s.verified).toBe(2)
    expect(s.signups).toEqual({ last24h: 1, previous24h: 1, last7d: 2, previous7d: 1, last30d: 3, previous30d: 1 })
    // The later of the last sign-in and the last time the app was open
    expect(s.active).toEqual({ last24h: 1, last7d: 2, last30d: 3 })
  })

  it('gives signups per UTC day ending today, and the accounts from before', async () => {
    const s = await userStats(db, 30, NOW)
    expect(s.days).toBe(30)
    expect(s.growth.perDay).toHaveLength(30)
    expect(s.growth.before).toBe(2)
    expect(s.growth.perDay.at(-1)).toBe(1)
    expect(s.growth.perDay.at(-2)).toBe(1)
    expect(s.growth.perDay.at(-12)).toBe(1)
    expect(s.growth.before + s.growth.perDay.reduce((x, y) => x + y, 0)).toBe(s.total)
  })

  it('reaches back to the first signup for all of it', async () => {
    const s = await userStats(db, 0, NOW)
    expect(s.days).toBe(204)
    expect(s.growth.before).toBe(0)
    expect(s.growth.perDay[0]).toBe(1)
  })

  it('is for admins only and reuses an answer for a minute', async () => {
    await made('player', '2026-12-01T10:00:00Z')
    let clock = NOW
    const app = createFastify()
    app.register(adminUsersApiPlugin, { db, now: () => clock })
    const get = (user: string) => app.inject({ method: 'GET', url: '/api/admin/users/stats?days=30', headers: { 'x-user': user } })

    expect((await get('player')).statusCode).toBe(403)
    expect((await app.inject({ method: 'GET', url: '/api/admin/users/stats?days=7', headers: { 'x-user': 'admin' } })).statusCode).toBe(400)
    const first = await get('admin')
    expect(first.statusCode).toBe(200)
    expect(first.json().total).toBe(6)

    await made('late', '2026-12-21T11:00:00Z')
    clock += STATS_CACHE_MS - 1
    expect((await get('admin')).json().total).toBe(6)
    clock += 2
    expect((await get('admin')).json().total).toBe(7)
  })
})
