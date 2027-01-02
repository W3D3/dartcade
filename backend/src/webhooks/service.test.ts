import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { insertWebhook, PAUSE_AFTER, pruneDeliveries, recordDelivery, type WebhookFields } from '../db/webhooks.js'
import type { Snapshot } from '../schema/game-ws.js'
import { insertBoard, insertUsers } from '../test/fixtures.js'
import type { WebhookSend } from '../bridge-gw/connections.js'
import type { OutgoingRequest, Outcome } from './remote.js'
import { LIMITS, WebhooksService, type WebhooksDeps } from './service.js'

const T20 = { segment: { name: 'T20', number: 20, bed: 'Triple', multiplier: 3 }, score: 60 }
const S20 = { segment: { name: 'S20', number: 20, bed: 'SingleOuter', multiplier: 1 }, score: 20 }

const x01 = (darts: unknown[], scores: number[], currentPlayer = 0): Snapshot =>
  ({
    type: 'snapshot',
    sessionId: 'g1',
    gameId: 'x01',
    status: 'active',
    players: [{ name: 'Anna' }, { name: 'Ben' }],
    results: null,
    game: {
      phase: 'game',
      currentPlayer,
      winner: null,
      scores,
      visitStartScores: [501, 501],
      bustThisVisit: false,
      visitLocked: false,
      currentVisitDarts: darts,
      totalVisits: [0, 0],
      legs: [0, 0],
      firstTo: 1,
    },
  }) as unknown as Snapshot

const hook = (o: Partial<WebhookFields> = {}): WebhookFields => ({
  name: 'hook',
  enabled: true,
  event: 'visit.finished',
  conditions: { player: 'any', modes: null, myBoard: false, value: null },
  target: 'remote',
  board_id: null,
  method: 'POST',
  url: 'https://hooks.example.com/x',
  headers: [],
  body_type: 'json',
  body: '{"p": "{{player}}", "s": {{score}}}',
  timeout_ms: 5000,
  retries: 0,
  cooldown_s: 0,
  signing_secret: null,
  others_names: false,
  ...o,
})

describe.skipIf(!process.env.TEST_DATABASE_URL)('WebhooksService', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('webhooks_service_test'))
    await insertUsers(db, ['anna', 'ben', 'carl'])
    await insertBoard(db, { id: 'board-a', owner_user_id: 'anna' })
  })
  afterAll(async () => {
    await close()
  })
  afterEach(async () => {
    await db.deleteFrom('webhooks').execute()
  })

  function setup(o: { answers?: Outcome[]; enabled?: (u: string) => boolean } = {}) {
    const local: { boardId: string; send: WebhookSend }[] = []
    let snap: Snapshot = x01([], [501, 501])
    let clock = 1_000_000
    const sent: { req: OutgoingRequest; at: number }[] = []
    const slept: number[] = []
    const answers = [...(o.answers ?? [])]
    const deps: WebhooksDeps = {
      db,
      enabled: u => Promise.resolve(o.enabled?.(u) ?? true),
      getSession: () => ({
        boardId: null,
        seats: [
          { userId: 'anna', boardId: 'board-a', boardName: 'Living room' },
          { userId: 'ben', boardId: 'board-a', boardName: 'Living room' },
        ],
        boardOwners: new Map([['board-a', 'anna']]),
      }),
      getSnapshot: () => snap,
      sessionOnBoard: () => 'g1',
      sendRemote: req => {
        sent.push({ req, at: clock })
        return Promise.resolve(answers.shift() ?? { ok: true, status: 200, durationMs: 5, error: null, excerpt: null, retryable: false })
      },
      local: {
        levelOf: () => 6,
        webhook: (boardId, send) => {
          local.push({ boardId, send })
          return Promise.resolve({ id: 'x', status: 204, duration_ms: 12 })
        },
      },
      now: () => clock,
      sleep: ms => {
        slept.push(ms)
        return Promise.resolve()
      },
      warn: () => {},
    }
    const service = new WebhooksService(deps)
    /** Pushes the next snapshot, as the engine would. */
    const push = async (next: Snapshot) => {
      snap = next
      await service.onPush('g1')
    }
    return { service, push, sent, slept, local, tick: (ms: number) => (clock += ms) }
  }

  /** A visit of 140 by Anna, from the start of the game. */
  async function visit140(push: (s: Snapshot) => Promise<void>) {
    await push(x01([], [501, 501]))
    await push(x01([T20], [441, 501]))
    await push(x01([T20, T20], [381, 501]))
    await push(x01([T20, T20, S20], [361, 501]))
  }

  const deliveries = () => db.selectFrom('webhook_deliveries').selectAll().orderBy('id').execute()

  it('sends the owner’s example to the players of the game and nobody else', async () => {
    await insertWebhook(
      db,
      'anna',
      hook({ conditions: { player: 'me', modes: null, myBoard: false, value: { field: 'score', op: '>=', value: 140 } } }),
    )
    await insertWebhook(db, 'ben', hook({ conditions: { player: 'me', modes: null, myBoard: false, value: null } }))
    await insertWebhook(db, 'ben', hook({ name: 'any' }))
    await insertWebhook(db, 'carl', hook())
    const { push, sent } = setup()
    await visit140(push)
    await vi.waitFor(async () => expect(await deliveries()).toHaveLength(2))
    // Anna's 140 for Anna, and for Ben's "any player" webhook as Seat 1 (his names switch is off); not Ben's
    // "only me", not Carl's: he isn't in the game
    expect(sent.map(s => s.req.body).sort()).toEqual(['{"p": "Anna", "s": 140}', '{"p": "Seat 1", "s": 140}'])
  })

  it('sends a local webhook through its board’s bridge and logs it as local', async () => {
    await insertWebhook(
      db,
      'anna',
      hook({ target: 'local', board_id: 'board-a', url: 'http://192.168.0.123:8123/api/webhook/x', timeout_ms: 3000, retries: 1 }),
    )
    const { push, sent, local } = setup()
    await visit140(push)
    await vi.waitFor(async () => expect(await deliveries()).toHaveLength(1))
    expect(sent).toEqual([])
    expect(local).toEqual([
      {
        boardId: 'board-a',
        send: expect.objectContaining({ url: 'http://192.168.0.123:8123/api/webhook/x', body: '{"p": "Anna", "s": 140}', retry: true }),
      },
    ])
    expect((await deliveries())[0]).toMatchObject({ via: 'local', ok: true, status: 204 })
  })

  it('sends other players as Seat N unless the owner turned their names on', async () => {
    const anyPlayer = { player: 'any' as const, modes: null, myBoard: false, value: null }
    await insertWebhook(db, 'anna', hook({ conditions: anyPlayer, body: '{"p": "{{player}}"}' }))
    await insertWebhook(db, 'anna', hook({ name: 'names on', conditions: anyPlayer, body: '{"p": "{{player}}"}', others_names: true }))
    const { push, sent } = setup()
    await push(x01([], [501, 501], 1))
    await push(x01([T20, T20, T20], [501, 321], 1))
    await vi.waitFor(() => expect(sent).toHaveLength(2))
    expect(sent.map(s => s.req.body).sort()).toEqual(['{"p": "Ben"}', '{"p": "Seat 2"}'])
  })

  it('keeps the owner’s own name and hides the others in a finished game’s places', async () => {
    await insertWebhook(
      db,
      'anna',
      hook({ event: 'game.finished', conditions: { player: 'any', modes: null, myBoard: false, value: null }, body: '{{payload}}' }),
    )
    const { push, sent } = setup()
    await push(x01([], [501, 501]))
    const done = {
      ...x01([], [0, 501]),
      status: 'finished',
      results: [
        { placement: 1, forfeited: false },
        { placement: 2, forfeited: false },
      ],
    } as unknown as Snapshot
    ;(done.game as { winner: number | null }).winner = 0
    await push(done)
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    const env = JSON.parse(sent[0].req.body ?? '')
    expect(env.data).toEqual({
      winner: 'Anna',
      places: [
        { name: 'Anna', place: 1 },
        { name: 'Seat 2', place: 2 },
      ],
    })
    expect(env.player).toEqual({ seat: 1, name: 'Anna', isYou: true })
  })

  it('sends nothing for an owner without the flag', async () => {
    await insertWebhook(db, 'anna', hook())
    const { push, sent } = setup({ enabled: u => u !== 'anna' })
    await visit140(push)
    await new Promise(r => setTimeout(r, 50))
    expect(sent).toEqual([])
  })

  it('keeps the cooldown between fires', async () => {
    await insertWebhook(db, 'anna', hook({ event: 'dart.thrown', cooldown_s: 10 }))
    const { push, sent, tick } = setup()
    await push(x01([], [501, 501]))
    await push(x01([T20], [441, 501]))
    tick(5_000)
    await push(x01([T20, T20], [381, 501]))
    tick(6_000)
    await push(x01([T20, T20, S20], [361, 501]))
    await vi.waitFor(() => expect(sent).toHaveLength(2))
    expect(sent.map(s => s.at)).toEqual([1_000_000, 1_011_000])
  })

  it('retries a 5xx with backoff and logs the last try', async () => {
    const fail: Outcome = { ok: false, status: 503, durationMs: 5, error: 'HTTP 503', excerpt: null, retryable: true }
    await insertWebhook(db, 'anna', hook({ retries: 2 }))
    const { push, sent, slept } = setup({ answers: [fail, fail] })
    await visit140(push)
    await vi.waitFor(async () => expect(await deliveries()).toHaveLength(1))
    expect(sent).toHaveLength(3)
    expect(slept).toEqual([1000, 4000])
    expect((await deliveries())[0]).toMatchObject({ ok: true, status: 200, test: false, via: 'remote' })
  })

  it('drops fires past a minute’s limit and logs them', async () => {
    await insertWebhook(db, 'anna', hook({ event: 'dart.thrown' }))
    const { push, sent } = setup()
    const n = LIMITS.perUserPerMinute + 3
    await push(x01([], [501, 501]))
    // A dart, then Undo: a new dart every second push
    for (let i = 0; i < n; i++) {
      await push(x01([T20], [441, 501]))
      await push(x01([], [501, 501]))
    }
    await vi.waitFor(async () => expect(await deliveries()).toHaveLength(n))
    expect(sent).toHaveLength(LIMITS.perUserPerMinute)
    expect((await deliveries()).filter(d => d.error === 'Rate limited: too many fires')).toHaveLength(3)
    // The server's own limit is no failure of the endpoint's: nothing toward the pause
    expect(await db.selectFrom('webhooks').select('consecutive_failures').executeTakeFirstOrThrow()).toEqual({ consecutive_failures: 0 })
  })

  it('fires the takeout for the player up', async () => {
    await insertWebhook(
      db,
      'anna',
      hook({
        event: 'takeout.finished',
        body: '{"p": "{{player}}"}',
        conditions: { player: 'me', modes: null, myBoard: true, value: null },
      }),
    )
    const { service, sent } = setup()
    await service.onBoardEvent('board-a', 'takeout.finished')
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].req.body).toBe('{"p": "Anna"}')
  })

  it('pauses a webhook after failures in a row, and prunes the log', async () => {
    const row = await insertWebhook(db, 'anna', hook())
    if (!row) throw new Error('no row')
    const failed = {
      event: 'visit.finished',
      test: false,
      counts: true,
      via: 'remote' as const,
      ok: false,
      status: 500,
      durationMs: 1,
      error: 'HTTP 500',
      excerpt: null,
    }
    // Drops by the server's own limits and tests never count, however many
    for (let i = 0; i < PAUSE_AFTER + 5; i++) expect(await recordDelivery(db, row.id, { ...failed, counts: false })).toBe(false)
    expect(await db.selectFrom('webhooks').select(['consecutive_failures', 'enabled']).executeTakeFirstOrThrow()).toEqual({
      consecutive_failures: 0,
      enabled: true,
    })
    const paused: boolean[] = []
    for (let i = 0; i < PAUSE_AFTER + 15; i++) paused.push(await recordDelivery(db, row.id, failed))
    expect(paused.indexOf(true)).toBe(PAUSE_AFTER - 1)
    expect(await db.selectFrom('webhooks').select(['enabled', 'paused_reason']).executeTakeFirstOrThrow()).toEqual({
      enabled: false,
      paused_reason: 'failing',
    })
    await pruneDeliveries(db)
    expect(await deliveries()).toHaveLength(50)
  })
})
