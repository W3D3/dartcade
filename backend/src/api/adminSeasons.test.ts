import { useDbSingleton } from '../test/db.js'
import '../test/authByHeader.js'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { createFastify } from './fastify.js'
import { adminSeasonsApiPlugin } from './adminSeasons.js'
import { insertUsers } from '../test/fixtures.js'

describe.skipIf(!process.env.TEST_DATABASE_URL)('admin seasons API', { timeout: 20_000 }, () => {
  let db: Kysely<Database>
  let close: () => Promise<void>

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('admin_seasons_api_test'))
    useDbSingleton(db)
    await insertUsers(db, [
      { id: 'admin', name: 'Admin', role: 'admin' },
      { id: 'mod', name: 'Mod', role: 'moderator' },
    ])
  })
  afterAll(async () => {
    await close()
  })

  function app() {
    const a = createFastify()
    a.register(adminSeasonsApiPlugin, { db })
    return a
  }
  const year = 365 * 86_400_000
  const next = {
    name: 'Second season',
    track: 'season-1',
    startsAt: new Date(Date.now() + year).toISOString(),
    endsAt: new Date(Date.now() + 1.5 * year).toISOString(),
  }

  it('is for admins only', async () => {
    const headers = { 'x-user': 'mod' }
    expect((await app().inject({ method: 'GET', url: '/api/admin/seasons', headers })).statusCode).toBe(403)
    expect((await app().inject({ method: 'POST', url: '/api/admin/seasons', headers, payload: next })).statusCode).toBe(403)
  })

  it('lists the seasons and tracks, schedules one, and answers a refused change with its reason', async () => {
    const headers = { 'x-user': 'admin' }
    const made = await app().inject({ method: 'POST', url: '/api/admin/seasons', headers, payload: next })
    expect(made.statusCode).toBe(200)
    expect(made.json()).toMatchObject({ id: 2, name: 'Second season' })
    const listed = await app().inject({ method: 'GET', url: '/api/admin/seasons', headers })
    expect(listed.statusCode, listed.body).toBe(200)
    const list = listed.json()
    expect(list.tracks).toEqual(['season-1'])
    expect(list.seasons.map((s: { id: number; status: string }) => [s.id, s.status])).toEqual([
      [2, 'scheduled'],
      [1, 'current'],
    ])
    const again = await app().inject({ method: 'POST', url: '/api/admin/seasons', headers, payload: next })
    expect(again.statusCode).toBe(409)
    expect(again.json()).toEqual({ error: 'It has to start after every earlier season.' })
    expect((await app().inject({ method: 'POST', url: '/api/admin/seasons/9/start', headers })).statusCode).toBe(404)
  })
})
