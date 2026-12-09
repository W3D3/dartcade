import { useDbSingleton } from '../test/db.js'
import '../test/authByHeader.js'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { setupFlags } from '../flags/index.js'
import { dungeonContent, setDungeonContent } from '../games/dungeonContent.js'
import type { NewSessionSpec, SessionEngine } from '../session/engine.js'
import { CODE_ENEMIES, DEFAULT_CONTENT } from '../shared/dungeon/content/overrides.js'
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

  it('saves the enemies part the same way, and refuses a summon of no enemy', async () => {
    const imp = { ...CODE_ENEMIES.slime, name: 'Imp', hp: 40, appears: [{ room: 'fight', from: 1, weight: 2 }] }
    expect((await call('PUT', '/content/enemies', { enemies: { imp } })).json()).toMatchObject({
      part: 'enemies',
      saved: { enemies: { imp } },
    })
    expect(dungeonContent().enemies.imp).toMatchObject({ name: 'Imp', hp: 40, sprite: 'slime' })
    expect(dungeonContent().items).toEqual(DEFAULT_CONTENT.items)

    const call2 = { ...imp, pattern: [{ kind: 'summon', id: 'call', name: 'Call', enemy: 'dragon', hp: 0.5, cap: 1 }] }
    const bad = await call('PUT', '/content/enemies', { enemies: { imp: call2 } })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().details).toContainEqual({ path: 'enemies.imp.pattern', message: 'Call summons dragon, which is no enemy' })
  })

  it('saves the artifacts part, keeps class artifacts class ones, and weighs one on the first hero', async () => {
    const charm = { name: 'Lucky Charm', rarity: 'rare', trigger: 'On each dart', sprite: 'pinCushion', rules: [] }
    expect((await call('PUT', '/content/artifacts', { artifacts: { charm } })).statusCode).toBe(200)
    expect(dungeonContent().artifacts.charm).toMatchObject({ name: 'Lucky Charm' })
    const bad = await call('PUT', '/content/artifacts', { artifacts: { charm: { ...charm, rarity: 'class' } } })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().details).toContainEqual({
      path: 'artifacts.charm.rarity',
      message: 'Only the classes’ own artifacts are class artifacts',
    })

    const sim = await call('POST', '/simulate', {
      drafts: {},
      runs: 2,
      party: 1,
      difficulty: 'easy',
      floors: 5,
      average: 60,
      grant: 'charm',
    })
    expect(sim.statusCode).toBe(200)
    expect(sim.json().baseline).toMatchObject({ runs: 2 })
    expect(
      (await call('POST', '/simulate', { drafts: {}, runs: 1, party: 1, difficulty: 'easy', floors: 5, average: 60, grant: 'nope' }))
        .statusCode,
    ).toBe(400)
  })

  it("starts a run on the admin's own seat", async () => {
    const r = await call('POST', '/play', { difficulty: 'hard', floors: 7 })
    expect(r.statusCode).toBe(201)
    expect(started).toMatchObject([
      { ownerUserId: 'admin', gameId: 'dungeon', config: { difficulty: 'hard', floors: 7 }, seats: [{ userId: 'admin', name: 'Admin' }] },
    ])
  })
})
