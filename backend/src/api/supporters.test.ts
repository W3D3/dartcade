import { useDbSingleton } from '../test/db.js'
import '../test/authByHeader.js'
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import rateLimit from '@fastify/rate-limit'
import { pino } from 'pino'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { pruneSupporters } from '../db/supporters.js'
import { setOverrides, setupFlags } from '../flags/index.js'
import type { Mail } from '../mail/transport.js'
import { insertUsers } from '../test/fixtures.js'
import { createFastify } from './fastify.js'
import { supportersApiPlugin } from './supporters.js'

const TOKEN = 'kofi-secret-token'

describe.skipIf(!process.env.TEST_DATABASE_URL)('supporters API', { timeout: 20_000 }, () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  const sent: Mail[] = []
  const lines: string[] = []

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('supporters_api_test'))
    useDbSingleton(db)
    await setupFlags(new Set())
    await setOverrides(new Map([['support.badge.enabled', { mode: 'users', userIds: ['ann', 'bob', 'cat'] }]]))
    await insertUsers(db, [
      { id: 'admin', role: 'admin', emailVerified: true },
      { id: 'ann', email: 'Ann.Donor@Example.com', emailVerified: true },
      { id: 'bob', emailVerified: true },
      { id: 'cat', email: 'cat@example.com', emailVerified: false },
      { id: 'off', emailVerified: true },
    ])
  })
  afterAll(async () => {
    await setOverrides(new Map())
    await close()
  })
  beforeEach(() => {
    sent.length = 0
    lines.length = 0
  })

  function app(env: Record<string, string | undefined> = { KOFI_WEBHOOK_TOKEN: TOKEN }) {
    const a = createFastify()
    void a.register(rateLimit, { global: false })
    // Every log line a request writes, to check the email and the token never reach one
    a.addHook('onRequest', (req, _reply, next) => {
      req.log = pino({ level: 'trace' }, { write: (line: string) => void lines.push(line) })
      next()
    })
    a.register(supportersApiPlugin, { db, mailer: { send: (m: Mail) => void sent.push(m) }, env, appUrl: 'https://darts.test' })
    return a
  }

  let seq = 0
  const event = (over: Record<string, unknown> = {}) => ({
    verification_token: TOKEN,
    message_id: `msg-${++seq}`,
    kofi_transaction_id: `tx-${seq}`,
    timestamp: '2026-12-19T18:00:00Z',
    type: 'Donation',
    is_public: true,
    from_name: 'Someone',
    message: 'Keep it up',
    amount: '3.00',
    url: 'https://ko-fi.com/Home/CoffeeShop?txid=x',
    email: 'someone@example.com',
    currency: 'EUR',
    is_subscription_payment: false,
    is_first_subscription_payment: false,
    ...over,
  })
  const post = (body: string, env?: Record<string, string | undefined>) =>
    app(env).inject({
      method: 'POST',
      url: '/api/webhooks/kofi',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: body,
    })
  const form = (e: object) => new URLSearchParams({ data: JSON.stringify(e) }).toString()
  const donation = (externalId: string) =>
    db.selectFrom('supporter_donations').selectAll().where('external_id', '=', externalId).executeTakeFirst()
  const holds = async (userId: string) =>
    (await db.selectFrom('user_unlocks').select('perk_id').where('user_id', '=', userId).where('perk_id', '=', 'badge.supporter').execute())
      .length > 0

  describe('Ko-fi webhook', () => {
    it('is off (404) while KOFI_WEBHOOK_TOKEN is unset', async () => {
      expect((await post(form(event()), {})).statusCode).toBe(404)
      expect((await post(form(event()), { KOFI_WEBHOOK_TOKEN: '  ' })).statusCode).toBe(404)
    })

    it('refuses another token with 401 and no detail, storing nothing', async () => {
      const e = event({ verification_token: 'guess' })
      const res = await post(form(e))
      expect(res.statusCode).toBe(401)
      expect(res.json()).toEqual({ error: 'unauthorized' })
      expect(await donation(e.kofi_transaction_id)).toBeUndefined()
    })

    it('refuses a malformed body with 400', async () => {
      expect((await post('nothing=here')).statusCode).toBe(400)
      expect((await post('data=%7Bnot%20json')).statusCode).toBe(400)
      expect((await post(form(event({ amount: 'lots' })))).statusCode).toBe(400)
      expect((await post(form(event({ type: 'Refund' })))).statusCode).toBe(400)
      expect((await post(form(event({ kofi_transaction_id: undefined })))).statusCode).toBe(400)
    })

    it('gives a verified account whose email matches, in any case, the badge; drops the email; logs neither it nor the token', async () => {
      const e = event({ email: ' ann.DONOR@example.COM ', amount: '12.5', currency: 'usd' })
      const res = await post(form(e))
      expect(res.statusCode).toBe(204)
      expect(await holds('ann')).toBe(true)
      expect(await donation(e.kofi_transaction_id)).toMatchObject({
        provider: 'kofi',
        kind: 'donation',
        email: null,
        amount_cents: 1250,
        currency: 'USD',
        matched_user_id: 'ann',
      })
      const logged = lines.join('\n').toLowerCase()
      expect(logged).toContain('donation received')
      expect(logged).not.toContain('ann.donor')
      expect(logged).not.toContain(TOKEN)
    })

    it('records a redelivered payment once', async () => {
      const e = event({ email: 'repeat@example.com' })
      expect((await post(form(e))).statusCode).toBe(204)
      expect((await post(form({ ...e, message_id: 'another' }))).statusCode).toBe(204)
      expect(await db.selectFrom('supporter_donations').select('id').where('email', '=', 'repeat@example.com').execute()).toHaveLength(1)
    })

    it('keeps an unverified or unknown email unmatched, for a claim', async () => {
      const e = event({ email: 'cat@example.com' })
      await post(form(e))
      expect(await holds('cat')).toBe(false)
      expect(await donation(e.kofi_transaction_id)).toMatchObject({ email: 'cat@example.com', matched_user_id: null })
    })

    it('counts every Ko-fi type as a payment', async () => {
      for (const [type, kind] of [
        ['Subscription', 'subscription'],
        ['Shop Order', 'shop_order'],
        ['Commission', 'commission'],
      ]) {
        const e = event({ type, email: null, is_subscription_payment: type === 'Subscription' })
        expect((await post(form(e))).statusCode, type).toBe(204)
        expect(await donation(e.kofi_transaction_id)).toMatchObject({ kind, email: null })
      }
    })
  })

  describe('claiming a donation made with another email', () => {
    const claim = (user: string, email: string) =>
      app().inject({ method: 'POST', url: '/api/me/supporter/claim', headers: { 'x-user': user }, payload: { email } })
    const confirm = (user: string, token: string) =>
      app().inject({ method: 'POST', url: '/api/me/supporter/claim/confirm', headers: { 'x-user': user }, payload: { token } })
    const tokenOf = (m: Mail) => /supporter=([\w-]+)/.exec(m.text)?.[1] ?? ''

    beforeAll(async () => {
      await post(form(event({ email: 'bob.old@example.com', kofi_transaction_id: 'tx-bob-1' })))
      await post(form(event({ email: 'bob.old@example.com', kofi_transaction_id: 'tx-bob-2' })))
    })

    it('answers the same for an address that donated and one that did not, mailing only the first', async () => {
      const yes = await claim('bob', 'Bob.Old@example.com')
      const no = await claim('bob', 'nobody@example.com')
      expect([yes.statusCode, no.statusCode]).toEqual([204, 204])
      expect(yes.body).toBe(no.body)
      expect(sent.map(m => m.to)).toEqual(['bob.old@example.com'])
      expect(sent[0].text).toContain('https://darts.test/#/settings/profile?supporter=')
      expect(sent[0].text).not.toContain('bob')
    })

    it('gives the badge once to the account that asked, never to another', async () => {
      await claim('bob', 'bob.old@example.com')
      const token = tokenOf(sent[0])
      expect((await confirm('ann', token)).statusCode).toBe(409)
      expect((await confirm('bob', 'made-up')).statusCode).toBe(409)
      expect((await confirm('bob', token)).statusCode).toBe(204)
      expect(await holds('bob')).toBe(true)
      expect((await confirm('bob', token)).statusCode).toBe(409)
      const rows = await db
        .selectFrom('supporter_donations')
        .select(['matched_user_id', 'email'])
        .where('external_id', 'in', ['tx-bob-1', 'tx-bob-2'])
        .execute()
      expect(rows).toEqual([
        { matched_user_id: 'bob', email: null },
        { matched_user_id: 'bob', email: null },
      ])
    })

    it('refuses an expired link', async () => {
      await post(form(event({ email: 'late@example.com' })))
      await claim('cat', 'late@example.com')
      await db
        .updateTable('supporter_claims')
        .set({ expires_at: new Date(Date.now() - 1000) })
        .execute()
      expect((await confirm('cat', tokenOf(sent[0]))).statusCode).toBe(409)
      expect(await holds('cat')).toBe(false)
    })

    it('is not there without support.badge.enabled, and refuses what is no address', async () => {
      expect((await claim('off', 'x@example.com')).statusCode).toBe(404)
      expect((await claim('ann', 'not an address')).statusCode).toBe(400)
    })

    it('lets a user ask a few times an hour, then 429', async () => {
      const codes: number[] = []
      const a = app()
      for (let i = 0; i < 6; i++) {
        const res = await a.inject({
          method: 'POST',
          url: '/api/me/supporter/claim',
          headers: { 'x-user': 'ann' },
          payload: { email: 'q@example.com' },
        })
        codes.push(res.statusCode)
      }
      expect(codes.at(-1)).toBe(429)
    })
  })

  describe('admins', () => {
    it('list unmatched donations with the email masked, and hand one to an account with an audit row', async () => {
      const e = event({ email: 'zed.person@gmail.com', kofi_transaction_id: 'tx-zed' })
      await post(form(e))
      expect((await app().inject({ url: '/api/admin/donations', headers: { 'x-user': 'ann' } })).statusCode).toBe(403)
      const list = await app().inject({ url: '/api/admin/donations', headers: { 'x-user': 'admin' } })
      const body = list.json<{ total: number; donations: { id: string; email: string | null; provider: string }[] }>()
      expect(list.body).not.toContain('zed.person')
      expect(list.body).not.toContain('amount')
      const row = body.donations.find(d => d.email === 'z***@g***.com')!
      expect(row).toMatchObject({ provider: 'kofi' })

      const assign = (payload: object, id = row.id, user = 'admin') =>
        app().inject({ method: 'POST', url: `/api/admin/donations/${id}/assign`, headers: { 'x-user': user }, payload })
      expect((await assign({ userId: 'off' }, row.id, 'ann')).statusCode).toBe(403)
      expect((await assign({ userId: 'ghost' })).statusCode).toBe(400)
      expect((await assign({ userId: 'off' }, 'abc')).statusCode).toBe(400)
      expect((await assign({ userId: 'off' })).statusCode).toBe(204)
      expect(await holds('off')).toBe(true)
      expect((await assign({ userId: 'off' })).statusCode).toBe(404)
      const audit = await db.selectFrom('admin_audit').select(['action', 'target']).where('action', '=', 'user.supporter.assign').execute()
      expect(audit).toEqual([{ action: 'user.supporter.assign', target: 'off' }])
    })
  })

  it('prunes unmatched donations after a year and expired claim links, keeping matched ones', async () => {
    const yearAgo = new Date(Date.now() - 366 * 86_400_000)
    await db
      .updateTable('supporter_donations')
      .set({ received_at: yearAgo } as never)
      .execute()
    await pruneSupporters(db)
    const left = await db.selectFrom('supporter_donations').select('matched_user_id').execute()
    expect(left.length).toBeGreaterThan(0)
    expect(left.every(r => r.matched_user_id !== null)).toBe(true)
    expect(await db.selectFrom('supporter_claims').select('token_hash').where('expires_at', '<', new Date()).execute()).toEqual([])
  })

  it('deletes matched donations with the account', async () => {
    await db.deleteFrom('user').where('id', '=', 'ann').execute()
    expect(await db.selectFrom('supporter_donations').select('id').where('matched_user_id', '=', 'ann').execute()).toEqual([])
  })
})
