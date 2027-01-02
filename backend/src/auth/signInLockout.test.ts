import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import { betterAuth } from 'better-auth'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { authOptions } from './options.js'
import { APIError } from 'better-auth/api'
import { LOCKOUT, signInLockout } from './signInLockout.js'

describe.skipIf(!process.env.TEST_DATABASE_URL)('sign-in lockout', () => {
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
  const post = (path: string, body: unknown) =>
    auth.handler(
      new Request(base + '/api/auth' + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: base },
        body: JSON.stringify(body),
      }),
    )
  const signIn = (email: string, password: string) => post('/sign-in/email', { email, password })
  const failTimes = async (email: string, n: number) => {
    for (let i = 0; i < n; i++) expect((await signIn(email, 'wrong-password-1')).status).toBe(401)
  }

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('auth_lockout_test'))
    auth = makeAuth()
    for (const name of ['lena', 'max', 'ida'])
      await post('/sign-up/email', { name, email: `${name}@x.org`, password: 'doubletop-16', acceptTerms: true })
  })
  afterEach(() => vi.useRealTimers())
  afterAll(async () => close())

  it('locks password sign-in to an account after too many failures, whatever the address, until the window passes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    await failTimes('lena@x.org', LOCKOUT.failures)
    const locked = await signIn('Lena@X.org', 'doubletop-16')
    expect(locked.status).toBe(429)
    expect(((await locked.json()) as { message: string }).message).toMatch(/Try again in 15 minutes/)
    expect((await signIn('max@x.org', 'doubletop-16')).status).toBe(200)

    vi.setSystemTime(Date.now() + LOCKOUT.windowMs)
    expect((await signIn('lena@x.org', 'doubletop-16')).status).toBe(200)
  })

  it('starts counting again after a sign-in', async () => {
    await failTimes('ida@x.org', LOCKOUT.failures - 1)
    expect((await signIn('ida@x.org', 'doubletop-16')).status).toBe(200)
    await failTimes('ida@x.org', LOCKOUT.failures - 1)
    expect((await signIn('ida@x.org', 'doubletop-16')).status).toBe(200)
  })
})

describe('sign-in lockout memory', () => {
  it('drops the accounts whose window has passed once it counts too many', () => {
    let clock = 0
    const lockout = signInLockout(() => clock, 2)
    const wrongPassword = (email: string) =>
      lockout.after({ path: '/sign-in/email', body: { email } } as never, new APIError('UNAUTHORIZED'))
    wrongPassword('typo1@x.org')
    wrongPassword('typo2@x.org')
    clock += LOCKOUT.windowMs
    wrongPassword('typo3@x.org')
    expect(lockout.tracked).toBe(1)
  })
})
