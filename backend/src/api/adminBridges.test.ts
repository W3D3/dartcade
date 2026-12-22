import { useDbSingleton } from '../test/db.js'
import '../test/authByHeader.js'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { createFastify } from './fastify.js'
import { adminBridgesApiPlugin, CACHE_MS } from './adminBridges.js'
import { NO_OFFERS } from '../boards/bridgeRelease.js'
import { saveBridgeSeen, saveDiagnostics } from '../db/boardDiagnostics.js'
import { recordOnline } from '../db/onlineSamples.js'
import { insertBoard, insertUsers } from '../test/fixtures.js'

const NOW = Date.UTC(2026, 11, 22, 12, 0, 0)

describe.skipIf(!process.env.TEST_DATABASE_URL)('GET /api/admin/bridges', { timeout: 20_000 }, () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  let clock = NOW

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('admin_bridges_api_test'))
    useDbSingleton(db)
    await insertUsers(db, [
      { id: 'admin', name: 'Admin', emailVerified: true, role: 'admin' },
      { id: 'player', name: 'Player', emailVerified: true },
    ])
    await insertBoard(db, { id: 'b1', owner_user_id: 'player', name: 'Garage' })
    await insertBoard(db, { id: 'b2', owner_user_id: 'player', name: 'Never connected' })
    await saveDiagnostics(
      db,
      'b1',
      {
        bridge_version: '0.21.0',
        os: 'linux',
        arch: 'arm64',
        run_mode: 'service',
        container: false,
        uptime_s: 5,
        bm_version: '0.27.4',
        bm_flavour: 'headless',
        bm_flavour_from: 'process',
        cameras: { count: 3 },
        paths: {
          ws: { frames: 1, darts: 1, refused: 0, beds_upper: 1, beds_camel: 0 },
          poll: { frames: 0, darts: 0, refused: 0, beds_upper: 0, beds_camel: 0 },
        },
      },
      new Date(NOW - 3 * 86_400_000),
    )
    await saveBridgeSeen(db, 'b1', new Date(NOW - 2 * 86_400_000), { source: 'cameras', level: 4 })
    await saveBridgeSeen(db, 'b1', new Date(NOW - 86_400_000))
    await recordOnline(db, { online: 1, inGame: 0, bridges: 2 }, NOW - 3_600_000)
  })
  afterAll(async () => {
    await close()
  })

  async function get(user?: string) {
    const app = createFastify()
    await app.register(adminBridgesApiPlugin, { db, bridgeReleases: { offers: () => NO_OFFERS }, now: () => clock })
    return app.inject({ method: 'GET', url: '/api/admin/bridges', headers: user ? { 'x-user': user } : {} })
  }

  it('401s signed out and 403s a player', async () => {
    expect((await get()).statusCode).toBe(401)
    expect((await get('player')).statusCode).toBe(403)
  })

  it("lists every board with its kept hello and diagnostics, and an hour's peak of bridges online", async () => {
    const res = await get('admin')
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.totals).toMatchObject({ total: 2, online: 0, stale: 1, cameras: 1 })
    expect(body.bridges.map((b: { id: string }) => b.id)).toEqual(['b1', 'b2'])
    // the disconnect kept the hello's source and level, and moved last seen on
    expect(body.bridges[0]).toMatchObject({
      owner: { id: 'player', name: 'Player' },
      version: '0.21.0',
      os: 'linux',
      source: 'cameras',
      level: 4,
      seenAt: new Date(NOW - 86_400_000).toISOString(),
    })
    expect(body.bridges[1]).toMatchObject({ version: null, seenAt: null, source: null })
    expect(body.onlineHourly).toEqual([{ at: new Date(NOW - 3_600_000).toISOString(), bridges: 2 }])
  })

  it('answers from its cache for 30 s', async () => {
    const app = createFastify()
    await app.register(adminBridgesApiPlugin, { db, bridgeReleases: { offers: () => NO_OFFERS }, now: () => clock })
    const total = (res: { json(): unknown }) => (res.json() as { totals: { total: number } }).totals.total
    const first = await app.inject({ method: 'GET', url: '/api/admin/bridges', headers: { 'x-user': 'admin' } })
    await insertBoard(db, { id: 'b3', owner_user_id: 'player' })
    const cached = await app.inject({ method: 'GET', url: '/api/admin/bridges', headers: { 'x-user': 'admin' } })
    expect(total(cached)).toBe(total(first))
    clock += CACHE_MS
    const fresh = await app.inject({ method: 'GET', url: '/api/admin/bridges', headers: { 'x-user': 'admin' } })
    expect(total(fresh)).toBe(total(first) + 1)
  })
})
