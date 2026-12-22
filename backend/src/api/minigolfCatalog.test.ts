import '../test/authByHeader.js'
import { useDbSingleton } from '../test/db.js'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { insertUsers } from '../test/fixtures.js'
import { createFastify } from './fastify.js'
import { minigolfCoursesApiPlugin } from './minigolfCourses.js'
import { setupFlags } from '../flags/index.js'
import type { Hole } from '../shared/minigolf/types.js'

const hole = (name: string, par: number, extra: Partial<Hole> = {}): Hole => ({
  id: 'new',
  name,
  par,
  outline: [
    [0, 0],
    [500, 0],
    [500, 3000],
    [0, 3000],
  ],
  walls: [],
  bumpers: [],
  slopes: [],
  tee: [250, 2750],
  cup: { at: [250, 300], r: 80 },
  ...extra,
})

const bridge = { bridge: { from: [250, 2000] as const, to: [250, 1000] as const, width: 200, height: 60, ramp: 300, rails: true } }

describe.skipIf(!process.env.TEST_DATABASE_URL)('minigolf course catalog', { timeout: 30_000 }, () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  const as = (id: string) => ({ 'x-user': id })
  const ids: Record<string, string> = {}

  const call = (url: string, user = 'me') => {
    const a = createFastify()
    a.register(minigolfCoursesApiPlugin, { db })
    return a.inject({ method: 'GET', url, headers: as(user) })
  }
  const post = (url: string, user: string, payload?: object) => {
    const a = createFastify()
    a.register(minigolfCoursesApiPlugin, { db })
    return a.inject({ method: 'POST', url, headers: as(user), payload })
  }
  const names = async (url: string, user = 'me') => {
    const res = await call(url, user)
    expect(res.statusCode).toBe(200)
    return (res.json().courses as { name: string }[]).map(c => c.name)
  }

  /** A course of `owner`'s with these holes, published for `visibility` (null: left a draft). */
  async function course(owner: string, name: string, holes: Hole[], visibility: 'public' | 'friends' | null, difficulty = 2) {
    // An admin's course is official only when asked for
    const official = owner === 'admin' ? '?official=true' : ''
    const holeIds: string[] = []
    for (const h of holes) holeIds.push((await post(`/api/minigolf/holes${official}`, owner, { hole: h })).json().id)
    const c = (await post(`/api/minigolf/courses${official}`, owner, { name, description: `About ${name}`, difficulty, holeIds })).json()
    if (visibility) expect((await post(`/api/minigolf/courses/${c.id}/publish?visibility=${visibility}`, owner)).statusCode).toBe(200)
    ids[name] = c.id
  }

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('minigolf_catalog_api_test'))
    useDbSingleton(db)
    await insertUsers(db, [
      { id: 'admin', name: 'Admin', role: 'admin' },
      { id: 'me', name: 'Mia Me' },
      { id: 'friend', name: 'Fred Friend' },
      { id: 'stranger', name: 'Sam Stranger' },
    ])
    await db.insertInto('friendships').values({ id: 'f1', requester_id: 'me', addressee_id: 'friend', status: 'accepted' }).execute()
    await setupFlags(new Set(['minigolf.userCourses.enabled']))
    // Official courses are published (owner null) by an admin
    await course('admin', 'Greenway', [hole('a', 2), hole('b', 3)], 'public', 1)
    await course('me', 'My Links', [hole('c', 3, { bumpers: [{ at: [250, 1500], r: 60 }] })], 'public', 3)
    await course('me', 'My Draft', [hole('d', 2)], null)
    await course('friend', 'Fred Friends Only', [hole('e', 2, { items: [bridge] })], 'friends')
    await course('friend', 'Fred Public', [hole('f', 4)], 'public')
    await course('stranger', 'Sam Public', [hole('g', 2), hole('h', 2), hole('i', 2)], 'public')
    await course('stranger', 'Sam Friends Only', [hole('j', 2)], 'friends')
    await course('stranger', 'Sam Draft', [hole('k', 2)], null)
    await db
      .insertInto('game_sessions')
      .values([
        { id: 'g1', game_id: 'minigolf', config: JSON.stringify({ course: ids['Sam Public'] }), status: 'finished' },
        { id: 'g2', game_id: 'minigolf', config: JSON.stringify({ course: ids['Sam Public'] }), status: 'finished' },
        { id: 'g3', game_id: 'minigolf', config: JSON.stringify({ course: ids.Greenway }), status: 'finished' },
        { id: 'g4', game_id: 'x01', config: JSON.stringify({ course: ids.Greenway }), status: 'finished' },
      ])
      .execute()
    await db
      .insertInto('game_players')
      .values([
        { session_id: 'g1', seat: 0, name: 'Sam', user_id: 'stranger' },
        { session_id: 'g3', seat: 0, name: 'Mia', user_id: 'me' },
      ])
      .execute()
  }, 60_000)
  afterAll(async () => {
    await setupFlags(new Set())
    await close()
  })

  it('shows each source only what the viewer may read, never a draft or a stranger’s friends-only course', async () => {
    expect((await names('/api/minigolf/browse?sort=name')).sort()).toEqual([
      'Fred Friends Only',
      'Fred Public',
      'Greenway',
      'My Links',
      'Sam Public',
    ])
    expect(await names('/api/minigolf/browse?source=official')).toEqual(['Greenway'])
    expect(await names('/api/minigolf/browse?source=mine')).toEqual(['My Links'])
    expect(await names('/api/minigolf/browse?source=friends&sort=name')).toEqual(['Fred Friends Only', 'Fred Public'])
    expect(await names('/api/minigolf/browse?source=community')).toEqual(['Sam Public'])
    // The stranger sees the friend's public course, not the friends-only one
    expect(await names('/api/minigolf/browse?source=community&sort=name', 'stranger')).toEqual(['Fred Public', 'My Links'])
    // Your own published courses, friends-only too; never your drafts
    expect(await names('/api/minigolf/browse?source=mine&sort=name', 'stranger')).toEqual(['Sam Friends Only', 'Sam Public'])
  })

  it('a player without user courses sees only the official ones', async () => {
    await setupFlags(new Set())
    try {
      expect(await names('/api/minigolf/browse')).toEqual(['Greenway'])
      expect(await names('/api/minigolf/browse?source=community')).toEqual([])
      expect((await call(`/api/minigolf/courses/${ids['Sam Public']}/preview`)).statusCode).toBe(404)
    } finally {
      await setupFlags(new Set(['minigolf.userCourses.enabled']))
    }
  })

  it('cards carry the source, author, holes, par, plays, features, the viewer’s last game and a thumbnail', async () => {
    const res = (await call('/api/minigolf/browse?sort=name')).json()
    const byName = Object.fromEntries((res.courses as { name: string }[]).map(c => [c.name, c]))
    expect(byName.Greenway).toMatchObject({
      source: 'official',
      authorName: null,
      holeCount: 2,
      par: 5,
      plays: 1,
      difficulty: 1,
      lastPlayedAt: expect.any(String),
      thumbnail: expect.objectContaining({ name: 'a' }),
    })
    expect(byName['Sam Public']).toMatchObject({ source: 'community', authorName: 'Sam Stranger', plays: 2, lastPlayedAt: null, par: 6 })
    expect(byName['My Links']).toMatchObject({ source: 'mine', features: ['bumpers'] })
    expect(byName['Fred Friends Only']).toMatchObject({ source: 'friends', features: ['bridge'] })
    expect(res.total).toBe(5)
    expect(res.features).toEqual(['bridge', 'bumpers'])
  })

  it('filters by name or author, difficulty, holes, features and whether the viewer played it', async () => {
    expect(await names('/api/minigolf/browse?search=links')).toEqual(['My Links'])
    expect(await names('/api/minigolf/browse?search=stranger')).toEqual(['Sam Public'])
    expect(await names('/api/minigolf/browse?search=%25')).toEqual([])
    expect(await names('/api/minigolf/browse?difficulty=3')).toEqual(['My Links'])
    expect(await names('/api/minigolf/browse?minHoles=3')).toEqual(['Sam Public'])
    expect(await names('/api/minigolf/browse?minHoles=2&maxHoles=2')).toEqual(['Greenway'])
    expect(await names('/api/minigolf/browse?features=bridge')).toEqual(['Fred Friends Only'])
    expect(await names('/api/minigolf/browse?features=bridge,bumpers')).toEqual([])
    expect(await names('/api/minigolf/browse?played=true')).toEqual(['Greenway'])
    expect(await names('/api/minigolf/browse?played=false&source=official')).toEqual([])
    expect((await call('/api/minigolf/browse?features=no-such')).statusCode).toBe(400)
  })

  it('sorts by plays, name, newest and the viewer’s last game, and pages with a total', async () => {
    expect((await names('/api/minigolf/browse')).slice(0, 2)).toEqual(['Sam Public', 'Greenway'])
    expect(await names('/api/minigolf/browse?sort=name')).toEqual([
      'Fred Friends Only',
      'Fred Public',
      'Greenway',
      'My Links',
      'Sam Public',
    ])
    expect((await names('/api/minigolf/browse?sort=newest'))[0]).toBe('Sam Public')
    expect((await names('/api/minigolf/browse?sort=recent'))[0]).toBe('Greenway')
    const second = (await call('/api/minigolf/browse?sort=name&limit=2&offset=2')).json()
    expect(second.courses.map((c: { name: string }) => c.name)).toEqual(['Greenway', 'My Links'])
    expect(second.total).toBe(5)
    expect(second.features).toBeUndefined()
  })

  it('previews a readable published course with its holes in order, and 404s for anything else', async () => {
    const res = await call(`/api/minigolf/courses/${ids['Sam Public']}/preview`)
    expect(res.statusCode).toBe(200)
    expect(res.json().course).toMatchObject({ name: 'Sam Public', holeCount: 3 })
    expect(res.json().holes.map((h: Hole) => h.name)).toEqual(['g', 'h', 'i'])
    for (const hidden of ['Sam Friends Only', 'Sam Draft', 'My Draft'])
      expect((await call(`/api/minigolf/courses/${ids[hidden]}/preview`)).statusCode).toBe(404)
    expect((await call('/api/minigolf/courses/nope/preview')).statusCode).toBe(404)
    expect((await call(`/api/minigolf/courses/${ids['Fred Friends Only']}/preview`)).statusCode).toBe(200)
  })
})
