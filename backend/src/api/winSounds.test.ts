import '../test/authByHeader.js'
import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach, vi } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { makeZip } from '../caller/zipFixture.js'
import { makeMp3 } from '../caller/mp3Fixture.js'
import { createFastify } from './fastify.js'
import { voicesApiPlugin } from './voices.js'
import { winSoundsApiPlugin } from './winSounds.js'
import { insertUsers } from '../test/fixtures.js'
import { flagEnabled } from '../flags/index.js'

vi.mock('../flags/index.js', () => ({ flagEnabled: vi.fn(), loadFlagUser: vi.fn() }))

// 100 frames of 24 ms: 2.4 s, 38,400 bytes
const sound = Buffer.from(makeMp3({ frames: 100 }))
// A voice pack keeping one clip of 3000 bytes
const pack = Buffer.from(makeZip([{ name: '180.mp3', data: '1'.repeat(3000) }]))

describe.skipIf(!process.env.TEST_DATABASE_URL)('win sounds API', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('win_sounds_api_test'))
    await insertUsers(db, [
      { id: 'a', name: 'Anna' },
      { id: 'b', name: 'Ben' },
    ])
  })
  afterAll(async () => {
    await close()
  })
  beforeEach(() => {
    vi.mocked(flagEnabled).mockReset().mockResolvedValue(true)
  })
  afterEach(async () => {
    await db.deleteFrom('user_sounds').execute()
    await db.deleteFrom('voice_packs').execute()
    await db.deleteFrom('voice_clips').execute()
  })

  function makeApp(limitBytes = 1024 * 1024) {
    const app = createFastify()
    app.register(voicesApiPlugin, { db, limitBytes })
    app.register(winSoundsApiPlugin, { db, limitBytes })
    return app
  }
  type App = ReturnType<typeof makeApp>
  const put = (app: App, body: Buffer, kind = 'leg', user = 'a', type = 'audio/mpeg') =>
    app.inject({ method: 'PUT', url: `/api/me/win-sounds/${kind}`, headers: { 'content-type': type, 'x-user': user }, payload: body })
  const get = (app: App, url: string, user = 'a') => app.inject({ method: 'GET', url, headers: { 'x-user': user } })
  const del = (app: App, kind: string, user = 'a') =>
    app.inject({ method: 'DELETE', url: `/api/me/win-sounds/${kind}`, headers: { 'x-user': user } })
  const importPack = (app: App) =>
    app.inject({
      method: 'POST',
      url: '/api/voice-packs?name=pack.zip',
      headers: { 'content-type': 'application/zip', 'x-user': 'a' },
      payload: pack,
    })
  const used = async (app: App) => (await get(app, '/api/voice-packs')).json().usage.bytes

  it('answers 404 on every route while winsounds.enabled is off', async () => {
    vi.mocked(flagEnabled).mockResolvedValue(false)
    const app = makeApp()
    const r = await put(app, sound)
    expect(r.statusCode).toBe(404)
    expect((await get(app, '/api/me/win-sounds')).statusCode).toBe(404)
    expect((await get(app, '/api/me/win-sounds/leg')).statusCode).toBe(404)
    expect((await del(app, 'leg')).statusCode).toBe(404)
  })

  it('stores an MP3, lists it and serves it to its owner only', async () => {
    const app = makeApp()
    const res = await put(app, sound, 'match')
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({ bytes: sound.length })

    expect((await get(app, '/api/me/win-sounds')).json()).toEqual({ leg: null, match: res.json() })
    const file = await get(app, '/api/me/win-sounds/match')
    expect(file.headers['content-type']).toBe('audio/mpeg')
    expect(file.rawPayload.equals(sound)).toBe(true)

    expect((await get(app, '/api/me/win-sounds/match', 'b')).statusCode).toBe(404)
    expect((await get(app, '/api/me/win-sounds', 'b')).json()).toEqual({ leg: null, match: null })
    expect((await del(app, 'match', 'b')).statusCode).toBe(404)
  })

  it('refuses what is not a short MP3', async () => {
    const app = makeApp()
    for (const [body, error] of [
      [Buffer.from('hello'), 'Not an MP3 file'],
      [Buffer.from(makeMp3({ frames: 100, mpeg2: true })), 'Not an MP3 file'],
      [Buffer.from(makeMp3({ frames: 500 })), 'The sound is longer than 10 seconds'],
      [Buffer.alloc(1024 * 1024 + 1), 'The file is over 1 MB'],
    ] as const) {
      const res = await put(app, body)
      expect(res.statusCode).toBe(400)
      expect(res.json()).toEqual({ error: error })
    }
    expect((await put(app, sound, 'leg', 'a', 'audio/wav')).statusCode).toBe(415)
    expect((await put(app, sound, 'goal')).statusCode).toBe(400)
    expect(await used(app)).toBe(0)
  })

  it('shares one storage limit with the voice packs, and frees it on delete', async () => {
    const app = makeApp(40_000)
    expect((await put(app, sound)).statusCode).toBe(201)
    // A replacement counts its own size only
    expect((await put(app, sound)).statusCode).toBe(201)
    expect((await get(app, '/api/voice-packs')).json().usage).toEqual({
      bytes: sound.length,
      voices: 0,
      winSounds: sound.length,
      limitBytes: 40_000,
    })

    const over = await importPack(app)
    expect(over.statusCode).toBe(413)
    expect(over.json().error).toBe('Storage limit reached: 37.5 of 39.1 KB used, this pack needs 2.9 KB')

    expect((await del(app, 'leg')).statusCode).toBe(204)
    expect(await used(app)).toBe(0)
    expect((await importPack(app)).statusCode).toBe(201)
    expect((await get(app, '/api/voice-packs')).json().usage).toMatchObject({ bytes: 3000, voices: 3000, winSounds: 0 })

    const full = await put(app, sound, 'match')
    expect(full.statusCode).toBe(413)
    expect(full.json().error).toBe('Storage limit reached: 2.9 of 39.1 KB used, this sound needs 37.5 KB')
  })

  it('refuses every upload when uploads are off', async () => {
    const res = await put(makeApp(0), sound)
    expect(res.statusCode).toBe(413)
    expect(res.json()).toEqual({ error: 'Uploads are turned off' })
  })
})
