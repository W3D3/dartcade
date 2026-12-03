import { useDbSingleton } from '../test/db.js'
import '../test/authByHeader.js'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { setupFlags } from '../flags/index.js'
import { dungeonContent, setDungeonContent } from '../games/dungeonContent.js'
import type { NewSessionSpec, SessionEngine } from '../session/engine.js'
import { DEFAULT_CONTENT } from '../shared/dungeon/content/overrides.js'
import { insertUsers } from '../test/fixtures.js'
import { adminDungeonApiPlugin } from './adminDungeon.js'
import { createFastify } from './fastify.js'

const doc = (value: number) => ({
  items: { whetstoneRune: { name: 'Whetstone Rune', rarity: 'common', rings: [], effects: [{ effect: 'base_add', value }] } },
  board: [{ number: 20, item: 'whetstoneRune' }],
})

describe.skipIf(!process.env.TEST_DATABASE_URL)('admin dungeon content API', { timeout: 20_000 }, () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  let started: NewSessionSpec[] = []
  const engine = {
    getSessionByBoard: () => undefined,
    createWithSeats: (spec: NewSessionSpec) => {
      started.push(spec)
      return Promise.resolve({ sessionId: 's1' })
    },
  } as unknown as SessionEngine

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('admin_dungeon_api_test'))
    useDbSingleton(db)
    await setupFlags(new Set())
    await insertUsers(db, [
      { id: 'admin', name: 'Admin', role: 'admin' },
      { id: 'player', name: 'Player' },
    ])
  })
  afterAll(async () => {
    await close()
  })
  afterEach(async () => {
    started = []
    setDungeonContent(DEFAULT_CONTENT)
    await db.deleteFrom('dungeon_content').execute()
    await db.deleteFrom('admin_audit').execute()
  })

  const app = () => createFastify().register(adminDungeonApiPlugin, { db, engine })
  const call = (method: 'GET' | 'PUT' | 'POST', url: string, payload?: object, user = 'admin') =>
    app().inject({ method, url: `/api/admin/dungeon${url}`, headers: { 'x-user': user }, ...(payload && { payload }) })

  it('is for admins only', async () => {
    for (const [method, url] of [
      ['GET', '/content/segments'],
      ['PUT', '/content/segments'],
      ['POST', '/simulate'],
      ['POST', '/play'],
    ] as const)
      expect((await call(method, url, method === 'GET' ? undefined : {}, 'player')).statusCode).toBe(403)
  })

  it('saves a document, audits it, and new runs play it at once', async () => {
    expect((await call('GET', '/content/segments')).json()).toEqual({
      part: 'segments',
      saved: null,
      problems: [],
      savedBy: null,
      savedAt: null,
    })
    const saved = await call('PUT', '/content/segments', doc(25))
    expect(saved.json()).toMatchObject({ saved: doc(25), savedBy: 'Admin' })
    expect(dungeonContent().items.whetstoneRune.effects).toEqual([{ effect: 'base_add', value: 25 }])
    expect(dungeonContent().board).toEqual([{ number: 20, item: 'whetstoneRune' }])

    // Reset to default is saving the empty document
    await call('PUT', '/content/segments', { items: {}, board: [] })
    expect(dungeonContent()).toEqual(DEFAULT_CONTENT)
    expect(await db.selectFrom('admin_audit').select(['action', 'target']).execute()).toEqual([
      { action: 'dungeon.content.save', target: 'segments' },
      { action: 'dungeon.content.save', target: 'segments' },
    ])
  })

  it('refuses a broken document with every problem and keeps the saved one', async () => {
    await call('PUT', '/content/segments', doc(25))
    const bad = await call('PUT', '/content/segments', {
      items: { x: { ...doc(25).items.whetstoneRune, effects: [{ effect: 'mult_mul', value: 99 }] } },
      board: [{ number: 30, item: 'x' }],
    })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().details).toEqual([
      { path: 'items.x.effects.0.value', message: 'mult_mul must be 0 to 10' },
      { path: 'board.0.number', message: '30 is not on the board' },
    ])
    expect((await call('GET', '/content/segments')).json().saved).toEqual(doc(25))
  })

  it('simulates an unsaved document without saving it', async () => {
    const r = await call('POST', '/simulate', {
      drafts: { segments: doc(50) },
      runs: 3,
      party: 1,
      difficulty: 'easy',
      floors: 5,
      average: 60,
    })
    expect(r.statusCode).toBe(200)
    expect(r.json()).toMatchObject({ runs: 3 })
    expect(r.json().log.length).toBeGreaterThan(0)
    expect((await call('GET', '/content/segments')).json().saved).toBeNull()
  })

  it("starts a run on the admin's own seat", async () => {
    const r = await call('POST', '/play', { difficulty: 'hard', floors: 7 })
    expect(r.statusCode).toBe(201)
    expect(started).toMatchObject([
      { ownerUserId: 'admin', gameId: 'dungeon', config: { difficulty: 'hard', floors: 7 }, seats: [{ userId: 'admin', name: 'Admin' }] },
    ])
  })
})
