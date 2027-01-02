import '../test/authByHeader.js'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { flagEnabled } from '../flags/index.js'
import { insertBoard, insertUsers } from '../test/fixtures.js'
import type { OutgoingRequest, Outcome } from '../webhooks/remote.js'
import { WebhooksService } from '../webhooks/service.js'
import { createFastify } from './fastify.js'
import { webhooksApiPlugin } from './webhooks.js'

vi.mock('../flags/index.js', () => ({ flagEnabled: vi.fn(), loadFlagUser: vi.fn() }))

const input = {
  name: 'Flash on 140+',
  enabled: true,
  event: 'visit.finished',
  conditions: { player: 'me', modes: null, myBoard: false, value: { field: 'score', op: '>=', value: 140 } },
  target: 'remote',
  boardId: null,
  method: 'POST',
  url: 'https://ha.example.com/api/webhook/abcdefghijklmnop',
  headers: [{ name: 'Authorization', value: 'Bearer very-secret-token' }],
  bodyType: 'json',
  body: '{"who": "{{player}}", "score": {{score}}}',
  timeoutMs: 5000,
  retries: 0,
  cooldownS: 0,
  signing: true,
  othersNames: false,
}

describe.skipIf(!process.env.TEST_DATABASE_URL)('webhooks API', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  const sent: OutgoingRequest[] = []
  let answer: Outcome = { ok: true, status: 200, durationMs: 12, error: null, excerpt: 'ok', retryable: false }

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('webhooks_api_test'))
    await insertUsers(db, ['a', 'b'])
    await insertBoard(db, { id: 'board-a', owner_user_id: 'a' })
  })
  afterAll(async () => {
    await close()
  })
  beforeEach(() => {
    vi.mocked(flagEnabled).mockReset().mockResolvedValue(true)
    sent.length = 0
    answer = { ok: true, status: 200, durationMs: 12, error: null, excerpt: 'ok', retryable: false }
  })
  afterEach(async () => {
    await db.deleteFrom('webhooks').execute()
  })

  function makeApp() {
    const app = createFastify()
    const webhooks = new WebhooksService({
      db,
      enabled: () => Promise.resolve(true),
      getSession: () => undefined,
      getSnapshot: () => undefined,
      sessionOnBoard: () => null,
      sendRemote: req => {
        sent.push(req)
        return Promise.resolve(answer)
      },
      local: { levelOf: () => null, webhook: () => Promise.resolve('offline') },
      now: Date.now,
      sleep: () => Promise.resolve(),
      warn: () => {},
    })
    app.register(webhooksApiPlugin, { db, webhooks })
    return app
  }

  const call = (
    app: ReturnType<typeof makeApp>,
    user: string,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    payload?: object,
  ) => app.inject({ method, url, headers: { 'x-user': user }, payload })

  async function create(app: ReturnType<typeof makeApp>, user = 'a', body: object = input) {
    const res = await call(app, user, 'POST', '/api/webhooks', body)
    expect(res.statusCode, res.body).toBe(201)
    return res.json()
  }

  it('creates a webhook, answers its secret once and never its header values', async () => {
    const app = makeApp()
    const { webhook, signingSecret } = await create(app)
    expect(signingSecret).toMatch(/^whsec_/)
    expect(webhook.headers).toEqual([{ name: 'Authorization', set: true }])
    const list = await call(app, 'a', 'GET', '/api/webhooks')
    expect(list.json().limit).toBe(20)
    expect(list.body).not.toContain('very-secret-token')
    expect(list.body).not.toContain(signingSecret)
    expect(list.json().webhooks[0]).toMatchObject({
      name: 'Flash on 140+',
      signing: true,
      state: { paused: null, failures: 0, lastAt: null },
    })
  })

  it('keeps a saved header value when the form sends none, and the secret too', async () => {
    const app = makeApp()
    const { webhook } = await create(app)
    const res = await call(app, 'a', 'PUT', `/api/webhooks/${webhook.id}`, {
      ...input,
      name: 'Renamed',
      headers: [{ name: 'authorization' }],
    })
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json().signingSecret).toBeNull()
    const row = await db.selectFrom('webhooks').selectAll().executeTakeFirstOrThrow()
    expect(row.name).toBe('Renamed')
    expect(row.headers).toEqual([{ name: 'authorization', value: 'Bearer very-secret-token' }])
  })

  it('asks for a value for a new header without one', async () => {
    const res = await call(makeApp(), 'a', 'POST', '/api/webhooks', { ...input, headers: [{ name: 'X-Key' }] })
    expect(res.statusCode).toBe(400)
    expect(res.json()).toEqual({ error: 'invalid', problems: [{ path: 'headers.0.value', message: 'Give the header a value' }] })
  })

  it('answers what is wrong with a form', async () => {
    const res = await call(makeApp(), 'a', 'POST', '/api/webhooks', { ...input, url: 'ftp://x', body: '{"who": {{player}}}' })
    expect(res.statusCode).toBe(400)
    expect(res.json().problems.map((p: { path: string }) => p.path)).toEqual(['url', 'body'])
  })

  it('takes a local webhook only on a board of the owner’s', async () => {
    const app = makeApp()
    const local = { ...input, target: 'local', timeoutMs: 3000, url: 'http://192.168.0.123:8123/api/webhook/x' }
    expect((await call(app, 'b', 'POST', '/api/webhooks', { ...local, boardId: 'board-a' })).json().problems).toEqual([
      { path: 'boardId', message: 'Not one of your boards' },
    ])
    expect((await call(app, 'a', 'POST', '/api/webhooks', { ...local, boardId: 'board-a' })).statusCode).toBe(201)
  })

  it('hides another player’s webhook behind a 404 on every route', async () => {
    const app = makeApp()
    const { webhook } = await create(app)
    const id = webhook.id
    for (const [method, url, body] of [
      ['PUT', `/api/webhooks/${id}`, input],
      ['PATCH', `/api/webhooks/${id}`, { enabled: false }],
      ['DELETE', `/api/webhooks/${id}`],
      ['POST', `/api/webhooks/${id}/duplicate`],
      ['POST', `/api/webhooks/${id}/secret`],
      ['GET', `/api/webhooks/${id}/deliveries`],
      ['POST', '/api/webhooks/test', { webhook: { ...input, headers: [{ name: 'Authorization' }] }, id }],
    ] as const) {
      const res = await call(app, 'b', method, url, body)
      expect(res.statusCode, `${method} ${url}`).toBe(404)
    }
    expect((await call(app, 'b', 'GET', '/api/webhooks')).json().webhooks).toEqual([])
    expect(sent).toEqual([])
  })

  it('stops at the most webhooks a player may have', async () => {
    const app = makeApp()
    for (let i = 0; i < 20; i++) await create(app, 'a', { ...input, signing: false })
    const res = await call(app, 'a', 'POST', '/api/webhooks', input)
    expect(res.statusCode).toBe(409)
    expect(res.json().error).toBe('You can have 20 webhooks')
  })

  it('is absent with the flag off', async () => {
    vi.mocked(flagEnabled).mockResolvedValue(false)
    expect((await call(makeApp(), 'a', 'GET', '/api/webhooks')).statusCode).toBe(404)
  })

  it('duplicates a webhook off, with its header values and a new secret', async () => {
    const app = makeApp()
    const { webhook, signingSecret } = await create(app)
    const res = await call(app, 'a', 'POST', `/api/webhooks/${webhook.id}/duplicate`)
    expect(res.statusCode).toBe(201)
    const copy = res.json()
    expect(copy.webhook).toMatchObject({ name: 'Flash on 140+ (copy)', enabled: false })
    expect(copy.signingSecret).not.toBe(signingSecret)
    const row = await db.selectFrom('webhooks').selectAll().where('id', '=', copy.webhook.id).executeTakeFirstOrThrow()
    expect(row.headers).toEqual([{ name: 'Authorization', value: 'Bearer very-secret-token' }])
  })

  it('sends a test with the saved header value, signed, and logs it redacted', async () => {
    const app = makeApp()
    const { webhook } = await create(app)
    answer = {
      ok: false,
      status: 401,
      durationMs: 30,
      error: 'HTTP 401',
      excerpt: 'bad token Bearer very-secret-token for abcdefghijklmnop',
      retryable: false,
    }
    const res = await call(app, 'a', 'POST', '/api/webhooks/test', {
      webhook: { ...input, headers: [{ name: 'Authorization' }] },
      id: webhook.id,
    })
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json()).toEqual({ ok: false, status: 401, durationMs: 30, error: 'HTTP 401', excerpt: 'bad token ••• for •••' })
    expect(sent).toHaveLength(1)
    expect(sent[0].headers.authorization).toBe('Bearer very-secret-token')
    expect(sent[0].headers['x-dartcade-signature']).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/)
    expect(JSON.parse(sent[0].body ?? '')).toEqual({ who: 'Lena', score: 140 })
    const log = (await call(app, 'a', 'GET', `/api/webhooks/${webhook.id}/deliveries`)).json().deliveries
    expect(log).toEqual([
      expect.objectContaining({
        event: 'visit.finished',
        test: true,
        via: 'remote',
        ok: false,
        status: 401,
        excerpt: 'bad token ••• for •••',
      }),
    ])
    // A test never counts toward the pause
    expect((await call(app, 'a', 'GET', '/api/webhooks')).json().webhooks[0].state.failures).toBe(0)
  })

  it('turns a paused webhook on again and clears its failures', async () => {
    const app = makeApp()
    const { webhook } = await create(app)
    await db.updateTable('webhooks').set({ enabled: false, paused_reason: 'failing', consecutive_failures: 20 }).execute()
    const res = await call(app, 'a', 'PATCH', `/api/webhooks/${webhook.id}`, { enabled: true })
    expect(res.json()).toMatchObject({ enabled: true, state: { paused: null, failures: 0 } })
  })
})
