import { useDbSingleton } from '../test/db.js'
import '../test/authByHeader.js'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { createFastify } from './fastify.js'
import { adminDungeonArtApiPlugin } from './adminDungeonArt.js'
import { insertUsers } from '../test/fixtures.js'
import { makeGif, makePng, pngChunk } from '../test/artImages.js'

const b64 = (b: Buffer) => b.toString('base64')

describe.skipIf(!process.env.TEST_DATABASE_URL)('dungeon art API', { timeout: 20_000 }, () => {
  let db: Kysely<Database>
  let close: () => Promise<void>

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('dungeon_art_api_test'))
    useDbSingleton(db)
    await insertUsers(db, [
      { id: 'admin', name: 'Admin', emailVerified: true, role: 'admin' },
      { id: 'player', name: 'Player', emailVerified: true },
    ])
  })
  afterAll(async () => {
    await close()
  })

  async function call(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, user?: string, payload?: object, maxImages?: number) {
    const app = createFastify()
    await app.register(adminDungeonArtApiPlugin, { db, maxImages })
    return app.inject({ method, url, payload, headers: user ? { 'x-user': user } : {} })
  }
  const upload = (body: object, user = 'admin', max?: number) => call('POST', '/api/admin/dungeon/art', user, body, max)

  it('is for admins only', async () => {
    const body = { name: 'Nope', png: b64(makePng()) }
    expect((await call('POST', '/api/admin/dungeon/art', undefined, body)).statusCode).toBe(401)
    expect((await upload(body, 'player')).statusCode).toBe(403)
    expect((await call('PATCH', '/api/admin/dungeon/art/nope', 'player', { name: 'x' })).statusCode).toBe(403)
    expect((await call('DELETE', '/api/admin/dungeon/art/nope', 'player')).statusCode).toBe(403)
  })

  it('stores a PNG as a still and a PNG with a GIF as an animation, and serves both', async () => {
    const png = makePng(8, 8)
    const gif = makeGif(8, 8, [10, 30])
    const still = await upload({ name: 'Fire Potion', png: b64(png) })
    expect(still.statusCode).toBe(201)
    expect(still.json()).toMatchObject({
      slug: 'fire-potion',
      name: 'Fire Potion',
      kind: 'png',
      width: 8,
      durationMs: null,
      uses: ['tinderbox'],
    })
    const moving = await upload({ name: 'Magic Ring', slug: 'magic-ring', png: b64(png), gif: b64(gif) })
    expect(moving.json()).toMatchObject({ kind: 'gif', durationMs: 400, bytes: png.length + gif.length })

    const list = (await call('GET', '/api/dungeon/art', 'player')).json()
    expect(list.items.map((i: { slug: string }) => i.slug)).toEqual(['fire-potion', 'magic-ring'])
    expect(list.max).toBe(500)

    const etag = moving.json().etag
    const img = await call('GET', `/api/dungeon/art/magic-ring.gif?v=${etag}`, 'player')
    expect(img.headers).toMatchObject({
      'content-type': 'image/gif',
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, max-age=31536000, immutable',
    })
    expect(img.rawPayload.equals(gif)).toBe(true)
    expect((await call('GET', '/api/dungeon/art/magic-ring.png', 'player')).headers['cache-control']).toBe('private, no-cache')
    expect((await call('GET', '/api/dungeon/art/fire-potion.gif', 'player')).statusCode).toBe(404)
    expect((await call('GET', '/api/dungeon/art/magic-ring.png')).statusCode).toBe(401)
  })

  it('refuses what is not a PNG or GIF by its bytes, however it is named', async () => {
    const svg = b64(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))
    expect((await upload({ name: 'Svg', png: svg })).statusCode).toBe(400)
    expect((await upload({ name: 'Swapped', png: b64(makeGif()) })).statusCode).toBe(400)
    expect((await upload({ name: 'Swapped2', png: b64(makePng()), gif: b64(makePng()) })).statusCode).toBe(400)
    expect((await upload({ name: 'Truncated', png: b64(makePng().subarray(0, 30)) })).statusCode).toBe(400)
    expect((await upload({ name: 'Not base64', png: '!!!!' })).statusCode).toBe(400)
  })

  it('refuses a big picture, a big file, a mismatched pair and a bad slug', async () => {
    expect((await upload({ name: 'Wide', png: b64(makePng(300, 4)) })).statusCode).toBe(400)
    expect((await upload({ name: 'Heavy', png: b64(makePng(8, 8, [pngChunk('tEXt', Buffer.alloc(129 * 1024))])) })).statusCode).toBe(400)
    expect((await upload({ name: 'Pair', png: b64(makePng(8, 8)), gif: b64(makeGif(9, 8)) })).statusCode).toBe(400)
    expect((await upload({ name: 'Slug', slug: 'Not A Slug', png: b64(makePng()) })).statusCode).toBe(400)
  })

  it('refuses a slug that is taken and a full library', async () => {
    expect((await upload({ name: 'Fire Potion', png: b64(makePng()) })).statusCode).toBe(409)
    expect((await upload({ name: 'One more', png: b64(makePng()) }, 'admin', 2)).statusCode).toBe(409)
  })

  it('renames and deletes, and blocks a delete while an artifact uses the image', async () => {
    const renamed = await call('PATCH', '/api/admin/dungeon/art/fire-potion', 'admin', { name: 'Red Potion' })
    expect(renamed.json()).toMatchObject({ slug: 'fire-potion', name: 'Red Potion' })
    expect((await call('PATCH', '/api/admin/dungeon/art/missing', 'admin', { name: 'x' })).statusCode).toBe(404)
    // Tinderbox shows fire-potion (shared/dungeon/content/artifacts.ts): it cannot be deleted while it does
    const used = await call('DELETE', '/api/admin/dungeon/art/fire-potion', 'admin')
    expect(used.statusCode).toBe(409)
    expect(used.json().error).toContain('tinderbox')
    expect(
      (await call('GET', '/api/dungeon/art', 'player')).json().items.find((i: { slug: string }) => i.slug === 'fire-potion').uses,
    ).toEqual(['tinderbox'])
    expect((await call('DELETE', '/api/admin/dungeon/art/magic-ring', 'admin')).statusCode).toBe(204)
    expect((await call('DELETE', '/api/admin/dungeon/art/magic-ring', 'admin')).statusCode).toBe(404)
  })
})
