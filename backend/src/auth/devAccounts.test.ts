import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import { betterAuth } from 'better-auth'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { authOptions } from './options.js'
import { seedDevAccounts } from './devAccounts.js'
import { DEV_ACCOUNTS, PREVIEW_REFUSAL } from '../shared/devAccounts.js'

describe.skipIf(!process.env.TEST_DATABASE_URL)('dev accounts', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  const base = 'http://localhost:3000'

  const makeAuth = () =>
    betterAuth({
      ...authOptions({ db, mail: { smtpUrl: null, from: null, verification: false }, mailer: null, trustedOrigins: [base] }),
      baseURL: base,
      secret: 'test-secret-at-least-32-characters-long',
      rateLimit: { enabled: false },
    })
  let auth: ReturnType<typeof makeAuth>
  const seed = () => seedDevAccounts(db, auth)

  const post = (path: string, body: unknown, cookie?: string) =>
    auth.handler(
      new Request(base + '/api/auth' + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: base, ...(cookie ? { cookie } : {}) },
        body: JSON.stringify(body),
      }),
    )
  const signIn = async (email: string, password: string) => {
    const res = await post('/sign-in/email', { email, password })
    return res.status === 200 ? (res.headers.get('set-cookie') ?? '').split(';')[0] : null
  }
  const refusal = async (res: Response) => ({ status: res.status, message: ((await res.json()) as { message?: string }).message })
  const preview = () => {
    vi.stubEnv('PREVIEW_PR', '969')
    vi.stubEnv('PREVIEW_PR_URL', 'https://github.com/W3D3/dartcade/pull/969')
  }

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('dev_accounts_test'))
    auth = makeAuth()
    await seed()
    await post('/sign-up/email', { name: 'Visitor', email: 'visitor@x.org', password: 'doubletop-16', acceptTerms: true })
  })
  afterAll(() => close())
  afterEach(() => vi.unstubAllEnvs())

  it('seeds every dev account, the admin an admin', async () => {
    const users = await db
      .selectFrom('user')
      .select(['email', 'role', 'emailVerified'])
      .where('email', 'like', '%@dartcade.local')
      .execute()
    expect(users.map(u => u.email).sort()).toEqual(DEV_ACCOUNTS.map(a => a.email).sort())
    expect(users.find(u => u.email === 'admin@dartcade.local')).toMatchObject({ role: 'admin', emailVerified: true })
  })

  it('heals a changed password, a lost admin role and a ban on the next startup', async () => {
    const cookie = await signIn('admin@dartcade.local', 'admin1234')
    const changed = await post('/change-password', { currentPassword: 'admin1234', newPassword: 'locked-you-out' }, cookie ?? '')
    expect(changed.status).toBe(200)
    await db.updateTable('user').set({ role: 'user', banned: true }).where('email', '=', 'admin@dartcade.local').execute()
    expect(await signIn('admin@dartcade.local', 'admin1234')).toBeNull()

    await seed()

    expect(await signIn('admin@dartcade.local', 'admin1234')).not.toBeNull()
    const admin = await db
      .selectFrom('user')
      .select(['role', 'banned'])
      .where('email', '=', 'admin@dartcade.local')
      .executeTakeFirstOrThrow()
    expect(admin).toEqual({ role: 'admin', banned: false })
  })

  it('refuses, on a preview, what would lock a dev account', async () => {
    preview()
    const admin = await signIn('admin@dartcade.local', 'admin1234')
    expect(
      await refusal(await post('/change-password', { currentPassword: 'admin1234', newPassword: 'locked-you-out' }, admin ?? '')),
    ).toEqual({
      status: 403,
      message: PREVIEW_REFUSAL,
    })
    expect((await post('/change-email', { newEmail: 'mine@x.org' }, admin ?? '')).status).toBe(403)
    const luke = await db.selectFrom('user').select('id').where('email', '=', 'luke@dartcade.local').executeTakeFirstOrThrow()
    expect((await post('/admin/set-role', { userId: luke.id, role: 'admin' }, admin ?? '')).status).toBe(403)
    expect((await post('/admin/set-user-password', { userId: luke.id, newPassword: 'locked-you-out' }, admin ?? '')).status).toBe(403)
    expect(await signIn('admin@dartcade.local', 'admin1234')).not.toBeNull()
  })

  it('on a preview, refuses deletion and reset mail for everyone but lets others change their password', async () => {
    preview()
    const visitor = await signIn('visitor@x.org', 'doubletop-16')
    expect((await post('/delete-user', { password: 'doubletop-16' }, visitor ?? '')).status).toBe(403)
    expect((await post('/request-password-reset', { email: 'visitor@x.org' })).status).toBe(403)
    const changed = await post('/change-password', { currentPassword: 'doubletop-16', newPassword: 'doubletop-17' }, visitor ?? '')
    expect(changed.status).toBe(200)
  })
})
