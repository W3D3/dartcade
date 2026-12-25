import { useDbSingleton } from '../test/db.js'
import '../test/authByHeader.js'
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { createFastify } from './fastify.js'
import { maintenanceApiPlugin } from './maintenance.js'
import { insertUsers } from '../test/fixtures.js'

describe.skipIf(!process.env.TEST_DATABASE_URL)('maintenance API', { timeout: 20_000 }, () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  const push = vi.fn()

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('maintenance_api_test'))
    useDbSingleton(db)
    await insertUsers(db, [
      { id: 'admin', name: 'Admin', role: 'admin' },
      { id: 'mod', name: 'Mod', role: 'moderator' },
      { id: 'player', name: 'Player' },
    ])
  })
  afterAll(async () => {
    await close()
  })
  afterEach(async () => {
    push.mockReset()
    await db.deleteFrom('maintenance_notice').execute()
    await db.deleteFrom('admin_audit').execute()
  })

  function app() {
    const a = createFastify()
    a.register(maintenanceApiPlugin, { db, push })
    return a
  }
  const asAdmin = { 'x-user': 'admin' }
  const hour = 3_600_000
  const inHours = (h: number) => new Date(Date.now() + h * hour).toISOString()
  const put = (payload: object, headers: Record<string, string> = asAdmin) =>
    app().inject({ method: 'PUT', url: '/api/admin/maintenance', headers, payload })
  const publicNotice = async () => (await app().inject({ method: 'GET', url: '/api/maintenance' })).json().notice

  it('refuses players and moderators on every admin route', async () => {
    for (const user of ['player', 'mod']) {
      const headers = { 'x-user': user }
      expect((await app().inject({ method: 'GET', url: '/api/admin/maintenance', headers })).statusCode).toBe(403)
      expect((await put({ message: 'Down tonight', tone: 'info' }, headers)).statusCode).toBe(403)
      expect((await app().inject({ method: 'DELETE', url: '/api/admin/maintenance', headers })).statusCode).toBe(403)
    }
    expect((await put({ message: 'Down tonight', tone: 'info' }, {})).statusCode).toBe(401)
    expect(await publicNotice()).toBeUndefined()
  })

  it('answers the public route without signing in, with nothing before a notice', async () => {
    const res = await app().inject({ method: 'GET', url: '/api/maintenance' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({})
    expect(res.headers['cache-control']).toBe('public, max-age=15')
  })

  it('saves a notice, shows it to everyone, pushes it and audits it', async () => {
    const startsAt = inHours(2)
    const endsAt = inHours(4)
    const res = await put({ message: '  Upgrading   the server\n', tone: 'warning', startsAt, endsAt })
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.notice).toMatchObject({ message: 'Upgrading the server', tone: 'warning', startsAt, endsAt })
    expect(body.updatedBy).toEqual({ id: 'admin', name: 'Admin' })

    expect(await publicNotice()).toEqual(body.notice)
    expect(push).toHaveBeenCalledWith(body.notice)
    const audit = await db.selectFrom('admin_audit').selectAll().execute()
    expect(audit).toMatchObject([{ admin_user_id: 'admin', action: 'maintenance.set', target: 'maintenance' }])
  })

  it('replaces the one notice on a second save, leaving out a window it no longer has', async () => {
    await put({ message: 'First', tone: 'info', startsAt: inHours(1), endsAt: inHours(2) })
    await put({ message: 'Second', tone: 'info' })
    expect(await db.selectFrom('maintenance_notice').select('message').execute()).toEqual([{ message: 'Second' }])
    const notice = await publicNotice()
    expect(notice.message).toBe('Second')
    expect(notice).not.toHaveProperty('startsAt')
    expect(notice).not.toHaveProperty('endsAt')
  })

  it.each([
    [{ message: '   ', tone: 'info' }, 'Write a message'],
    [{ message: 'x'.repeat(281), tone: 'info' }, undefined],
    [{ message: 'Down', tone: 'info', startsAt: inHours(3), endsAt: inHours(2) }, 'The end must be after the start'],
    [{ message: 'Down', tone: 'info', endsAt: inHours(-1) }, 'The end has already passed'],
    [{ message: 'Down', tone: 'loud' }, undefined],
  ])('refuses %o', async (payload, error) => {
    const res = await put(payload)
    expect(res.statusCode).toBe(400)
    if (error) expect(res.json().error).toBe(error)
    expect(await db.selectFrom('maintenance_notice').selectAll().execute()).toEqual([])
    expect(push).not.toHaveBeenCalled()
  })

  it('stops showing a notice once its end has passed, while the admin still sees it', async () => {
    await put({ message: 'Done soon', tone: 'info', endsAt: inHours(1) })
    await db
      .updateTable('maintenance_notice')
      .set({ ends_at: new Date(Date.now() - 1000) })
      .execute()
    expect(await publicNotice()).toBeUndefined()
    const admin = await app().inject({ method: 'GET', url: '/api/admin/maintenance', headers: asAdmin })
    expect(admin.json().notice.message).toBe('Done soon')
  })

  it('clears the notice, pushes null and audits it, once', async () => {
    await put({ message: 'Down tonight', tone: 'info' })
    push.mockReset()
    const res = await app().inject({ method: 'DELETE', url: '/api/admin/maintenance', headers: asAdmin })
    expect(res.statusCode).toBe(204)
    expect(await publicNotice()).toBeUndefined()
    expect(push).toHaveBeenCalledWith(null)
    // A second clear changes nothing and writes no audit row
    await app().inject({ method: 'DELETE', url: '/api/admin/maintenance', headers: asAdmin })
    const actions = (await db.selectFrom('admin_audit').select('action').execute()).map(r => r.action)
    expect(actions).toEqual(['maintenance.set', 'maintenance.clear'])
  })
})
