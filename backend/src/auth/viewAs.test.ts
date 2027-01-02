import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { betterAuth } from 'better-auth'
import Fastify from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { authOptions } from './options.js'
import { auditViewAs, VIEW_AS_REFUSAL } from './viewAs.js'
import { insertUsers } from '../test/fixtures.js'

describe.skipIf(!process.env.TEST_DATABASE_URL)('View as', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  const base = 'http://localhost:3000'
  const makeAuth = () =>
    betterAuth({
      ...authOptions({
        db,
        mail: { smtpUrl: null, from: null, verification: false },
        mailer: null,
        trustedOrigins: [base],
        baseURL: base,
        passkeysEnabledFor: () => Promise.resolve(true),
      }),
      baseURL: base,
      secret: 'test-secret-at-least-32-characters-long',
      rateLimit: { enabled: false },
    })
  let auth: ReturnType<typeof makeAuth>
  const request = (method: 'GET' | 'POST', path: string, cookie: string, body?: unknown) =>
    auth.handler(
      new Request(base + '/api/auth' + path, {
        method,
        headers: { 'content-type': 'application/json', origin: base, cookie },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    )
  // The cookies a response leaves set, as one Cookie header (View as clears the session cookie, then sets it and the admin's own)
  const cookiesOf = (res: Response) => {
    const jar = new Map(res.headers.getSetCookie().map(c => c.split(';')[0].split('=') as [string, string]))
    return [...jar]
      .filter(([, value]) => value)
      .map(([name, value]) => `${name}=${value}`)
      .join('; ')
  }

  async function signUp(name: string): Promise<{ id: string; cookie: string }> {
    const res = await auth.handler(
      new Request(base + '/api/auth/sign-up/email', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: base },
        body: JSON.stringify({ name, email: `${name}@x.org`, password: 'doubletop-16', acceptTerms: true }),
      }),
    )
    expect(res.status).toBe(200)
    const { user } = (await res.json()) as { user: { id: string } }
    return { id: user.id, cookie: cookiesOf(res) }
  }

  const accountCalls: [string, 'GET' | 'POST', unknown][] = [
    ['/change-password', 'POST', { currentPassword: 'doubletop-16', newPassword: 'taken-over-16' }],
    ['/change-email', 'POST', { newEmail: 'taken@x.org' }],
    ['/update-user', 'POST', { name: 'Taken' }],
    ['/list-sessions', 'GET', undefined],
    ['/revoke-other-sessions', 'POST', {}],
    ['/passkey/generate-register-options', 'GET', undefined],
  ]

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('auth_view_as_test'))
    auth = makeAuth()
  })
  afterAll(async () => close())

  it("refuses the account's sign-in, email and session routes, and audits the end", async () => {
    const boss = await signUp('boss')
    await db.updateTable('user').set({ role: 'admin' }).where('id', '=', boss.id).execute()
    const pat = await signUp('pat')
    const started = await request('POST', '/admin/impersonate-user', boss.cookie, { userId: pat.id })
    expect(started.status).toBe(200)
    const viewing = cookiesOf(started)

    for (const [path, method, body] of accountCalls) {
      const res = await request(method, path, viewing, body)
      expect(res.status, path).toBe(403)
      expect(((await res.json()) as { message: string }).message, path).toBe(VIEW_AS_REFUSAL)
    }
    expect((await request('POST', '/admin/impersonate-user', viewing, { userId: boss.id })).status).toBe(403)
    const account = await db.selectFrom('user').select(['name', 'email']).where('id', '=', pat.id).executeTakeFirstOrThrow()
    expect(account).toEqual({ name: 'pat', email: 'pat@x.org' })

    expect((await request('POST', '/admin/stop-impersonating', viewing, {})).status).toBe(200)
    const audit = await db
      .selectFrom('admin_audit')
      .select(['admin_user_id', 'action', 'target'])
      .where('action', '=', 'user.impersonate.stop')
      .execute()
    expect(audit).toEqual([{ admin_user_id: boss.id, action: 'user.impersonate.stop', target: pat.id }])
  })

  it('leaves the same routes to the user themselves', async () => {
    const sam = await signUp('sam')
    expect((await request('GET', '/list-sessions', sam.cookie)).status).toBe(200)
    expect((await request('POST', '/revoke-other-sessions', sam.cookie, {})).status).toBe(200)
  })

  it('audits each change a View as session makes through the API, never a read', async () => {
    await db.deleteFrom('admin_audit').execute()
    await insertUsers(db, [{ id: 'vb', role: 'admin' }, 'vp'])
    const app = Fastify()
    app.addHook('onRequest', (req, _reply, done) => {
      req.userId = 'vp'
      req.impersonatedBy = req.headers['x-viewed-by'] === 'vb' ? 'vb' : null
      done()
    })
    app.addHook('onResponse', auditViewAs(db))
    app.get('/api/things', () => ({}))
    app.post('/api/things/:id', () => ({}))
    await app.inject({ method: 'GET', url: '/api/things', headers: { 'x-viewed-by': 'vb' } })
    await app.inject({ method: 'POST', url: '/api/things/7', headers: { 'x-viewed-by': 'vb' } })
    await app.inject({ method: 'POST', url: '/api/things/8' })
    await app.close()

    const rows = await db.selectFrom('admin_audit').select(['admin_user_id', 'action', 'target', 'detail']).execute()
    expect(rows).toEqual([
      {
        admin_user_id: 'vb',
        action: 'user.impersonate.request',
        target: 'vp',
        detail: { method: 'POST', route: '/api/things/:id', status: 200 },
      },
    ])
  })
})
