import '../test/authByHeader.js'
import { useDbSingleton } from '../test/db.js'
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import type { Kysely } from 'kysely'
import rateLimit from '@fastify/rate-limit'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { insertUsers } from '../test/fixtures.js'
import { deleteGame, invalidateGame, restoreGame } from '../db/adminGames.js'
import { createFastify } from './fastify.js'
import { minigolfCoursesApiPlugin } from './minigolfCourses.js'
import { minigolfModerationApiPlugin } from './minigolfModeration.js'
import { setupFlags } from '../flags/index.js'
import type { Hole } from '../shared/minigolf/types.js'

const hole = (id: string): Hole => ({
  id,
  name: 'Straight',
  par: 2,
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
})

const ON = ['minigolf.userCourses.enabled', 'minigolf.ratings.enabled']
const PLAYERS = ['ann', 'ben', 'cat', 'dan']

describe.skipIf(!process.env.TEST_DATABASE_URL)('minigolf course ratings', { timeout: 20_000 }, () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  const as = (user: string) => ({ 'x-user': user })

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('minigolf_ratings_api_test'))
    useDbSingleton(db)
    await insertUsers(db, [
      { id: 'admin', name: 'Admin', role: 'admin' },
      { id: 'mod', name: 'Mo Mod', role: 'moderator' },
      { id: 'owner', name: 'Olive Owner' },
      ...PLAYERS.map(id => ({ id, name: id.toUpperCase() })),
    ])
  })
  afterAll(async () => {
    await setupFlags(new Set())
    await close()
  })
  afterEach(async () => {
    await setupFlags(new Set(ON))
    await db.deleteFrom('game_sessions').execute()
    await db.deleteFrom('minigolf_courses').execute()
    await db.deleteFrom('minigolf_holes').execute()
    await db.deleteFrom('admin_audit').execute()
  })

  async function app() {
    const a = createFastify()
    await a.register(rateLimit, { global: false })
    await a.register(minigolfCoursesApiPlugin, { db })
    await a.register(minigolfModerationApiPlugin, { db })
    return a
  }
  const call = async (method: 'GET' | 'POST' | 'PUT', url: string, user: string, payload?: unknown) =>
    (await app()).inject({ method, url, headers: as(user), payload: payload as object })
  const rate = (id: string, user: string, stars: number) => call('PUT', `/api/minigolf/courses/${id}/rating`, user, { stars })
  const get = async (id: string, user: string) => (await call('GET', `/api/minigolf/courses/${id}`, user)).json()

  async function publishedCourse(name = 'Olive Links'): Promise<string> {
    await setupFlags(new Set(ON))
    const h = (await call('POST', '/api/minigolf/holes', 'owner', { hole: hole('h') })).json()
    const course = (await call('POST', '/api/minigolf/courses', 'owner', { name, description: '', difficulty: 2, holeIds: [h.id] })).json()
    expect((await call('POST', `/api/minigolf/courses/${course.id}/publish?visibility=public`, 'owner')).statusCode).toBe(200)
    return course.id
  }

  let gameNo = 0
  /** A game on the course with a seat for each of `users` (null: a guest). */
  async function game(course: string, users: (string | null)[], status = 'finished'): Promise<string> {
    const id = `g${++gameNo}`
    await db
      .insertInto('game_sessions')
      .values({ id, game_id: 'minigolf', config: JSON.stringify({ course }), status })
      .execute()
    await db
      .insertInto('game_players')
      .values(
        users.map((u, seat) => ({
          session_id: id,
          seat,
          name: u ?? 'Guest',
          user_id: u,
          placement: null,
          stats: null,
          throw_position: null,
          controller_user_id: null,
          board_db_id: null,
        })),
      )
      .execute()
    return id
  }

  it('lets only a player who finished a valid game on the course rate it, never its author', async () => {
    const id = await publishedCourse()
    expect((await rate(id, 'ann', 4)).json()).toEqual({ error: 'not played' })
    await game(id, ['ann'], 'aborted')
    await game(id, ['ben'], 'active')
    await game(id, [null, 'owner'])
    expect((await rate(id, 'ann', 4)).statusCode).toBe(409)
    expect((await rate(id, 'ben', 4)).statusCode).toBe(409)
    expect((await rate(id, 'owner', 5)).json()).toEqual({ error: 'your own course' })
    expect((await get(id, 'ann')).canRate).toBe(false)

    await game(id, ['ann', 'ben'])
    expect((await get(id, 'ann')).canRate).toBe(true)
    const res = await rate(id, 'ann', 4)
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ myRating: 4, canRate: true, rating: null })
    expect((await get(id, 'owner')).canRate).toBe(false)
  })

  it('keeps one rating per player, replaced when they change it', async () => {
    const id = await publishedCourse()
    await game(id, ['ann'])
    await rate(id, 'ann', 2)
    await rate(id, 'ann', 5)
    const rows = await db.selectFrom('minigolf_course_ratings').selectAll().execute()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ user_id: 'ann', stars: 5 })
    expect(rows[0].updated_at.getTime()).toBeGreaterThanOrEqual(rows[0].created_at.getTime())
  })

  it('hides the average from other players below three ratings, shows the author every count', async () => {
    const id = await publishedCourse()
    await game(id, PLAYERS)
    await rate(id, 'ann', 5)
    await rate(id, 'ben', 3)
    expect(await get(id, 'cat')).toMatchObject({ rating: null, myRating: null })
    expect((await get(id, 'cat')).ratingStats).toBeUndefined()
    expect((await get(id, 'owner')).ratingStats).toEqual({ average: 4, count: 2, distribution: [0, 0, 1, 0, 1] })

    await rate(id, 'cat', 1)
    expect((await get(id, 'dan')).rating).toEqual({ average: 3, count: 3 })
    expect((await get(id, 'ann')).myRating).toBe(5)
  })

  it('counts a rating only while its finished game stands: invalidated, restored, deleted', async () => {
    const id = await publishedCourse()
    const g = await game(id, ['ann'])
    await game(id, ['ben', 'cat'])
    for (const [u, s] of [
      ['ann', 1],
      ['ben', 5],
      ['cat', 5],
    ] as const)
      await rate(id, u, s)
    expect((await get(id, 'dan')).rating).toEqual({ average: 11 / 3, count: 3 })

    expect(await invalidateGame(db, g, 'mod', null)).toMatchObject({ recalculated: [] })
    expect((await get(id, 'dan')).rating).toBeNull()
    expect((await get(id, 'owner')).ratingStats).toMatchObject({ count: 2, average: 5 })
    expect((await get(id, 'ann')).myRating).toBe(1)

    await restoreGame(db, g, 'mod')
    expect((await get(id, 'dan')).rating).toMatchObject({ count: 3 })
    await deleteGame(db, g, 'admin')
    expect((await get(id, 'dan')).rating).toBeNull()
  })

  it("drops a deleted account's ratings", async () => {
    const id = await publishedCourse()
    await insertUsers(db, [{ id: 'gone', name: 'Gone' }])
    await game(id, ['gone'])
    await rate(id, 'gone', 3)
    await db.deleteFrom('user').where('id', '=', 'gone').execute()
    expect(await db.selectFrom('minigolf_course_ratings').selectAll().execute()).toEqual([])
  })

  it('sorts the catalog by rating and filters it by a minimum average', async () => {
    const low = await publishedCourse('Low')
    const high = await publishedCourse('High')
    const few = await publishedCourse('Few')
    await game(low, ['ann', 'ben', 'cat'])
    await game(high, ['ann', 'ben', 'cat'])
    await game(few, ['ann'])
    for (const u of ['ann', 'ben', 'cat']) {
      await rate(low, u, 2)
      await rate(high, u, 5)
    }
    await rate(few, 'ann', 5)

    const names = async (query: string) =>
      ((await call('GET', `/api/minigolf/browse?${query}`, 'dan')).json().courses as { id: string }[])
        .map(c => c.id)
        .filter(c => [low, high, few].includes(c))
    expect(await names('sort=rating')).toEqual([high, low, few])
    expect(await names('minRating=4')).toEqual([high])
    expect(await names('sort=rating&minRating=1.5')).toEqual([high, low])
    await setupFlags(new Set(['minigolf.userCourses.enabled']))
    expect(await names('minRating=4')).toHaveLength(3)
    await setupFlags(new Set(ON))
    const list = (await call('GET', '/api/minigolf/courses', 'ann')).json().courses
    expect(list.find((c: { id: string }) => c.id === high)).toMatchObject({ rating: { average: 5, count: 3 }, myRating: 5 })
  })

  it('carries the rating on the browse cards', async () => {
    const id = await publishedCourse()
    await game(id, ['ann', 'ben', 'cat'])
    for (const u of ['ann', 'ben', 'cat']) await rate(id, u, 4)
    const card = (await call('GET', '/api/minigolf/browse', 'ann')).json().courses[0]
    expect(card).toMatchObject({ id, rating: { average: 4, count: 3 }, myRating: 4 })
  })

  it('leaves the ratings out entirely while the flag is off', async () => {
    const id = await publishedCourse()
    await game(id, ['ann'])
    await setupFlags(new Set(['minigolf.userCourses.enabled']))
    const course = await get(id, 'ann')
    expect(course).not.toHaveProperty('rating')
    expect(course).not.toHaveProperty('canRate')
    expect((await rate(id, 'ann', 4)).statusCode).toBe(404)
  })

  it('lets moderators see who rated and remove a rating, with an audit row', async () => {
    const id = await publishedCourse()
    await game(id, ['ann', 'ben'])
    await rate(id, 'ann', 1)
    await rate(id, 'ben', 4)

    expect((await call('GET', '/api/admin/minigolf/ratings', 'ann')).statusCode).toBe(403)
    expect((await call('GET', `/api/admin/minigolf/courses/${id}/ratings`, 'owner')).statusCode).toBe(403)
    expect((await call('GET', '/api/admin/minigolf/ratings', 'mod')).json().courses).toEqual([
      { id, name: 'Olive Links', authorName: 'Olive Owner', ratings: 2, stats: { average: 2.5, count: 2, distribution: [1, 0, 0, 1, 0] } },
    ])
    const raters = (await call('GET', `/api/admin/minigolf/courses/${id}/ratings`, 'mod')).json().ratings
    expect(raters.map((r: { name: string; stars: number; counts: boolean }) => [r.name, r.stars, r.counts]).sort()).toEqual([
      ['ANN', 1, true],
      ['BEN', 4, true],
    ])

    const remove = (user: string) => call('POST', `/api/admin/minigolf/courses/${id}/ratings/ann/remove`, user, { reason: ' spite ' })
    expect((await remove('ann')).statusCode).toBe(403)
    expect((await remove('mod')).statusCode).toBe(204)
    expect((await remove('mod')).statusCode).toBe(404)
    expect(await db.selectFrom('admin_audit').select(['admin_user_id', 'action', 'target', 'detail']).execute()).toEqual([
      { admin_user_id: 'mod', action: 'minigolf.rating.remove', target: id, detail: { userId: 'ann', stars: 1, reason: 'spite' } },
    ])
    expect((await get(id, 'owner')).ratingStats).toMatchObject({ count: 1, average: 4 })
  })

  it('takes 20 ratings a minute per player', async () => {
    const id = await publishedCourse()
    await game(id, ['ann'])
    const a = await app()
    const put = () => a.inject({ method: 'PUT', url: `/api/minigolf/courses/${id}/rating`, headers: as('ann'), payload: { stars: 3 } })
    for (let i = 0; i < 20; i++) expect((await put()).statusCode).toBe(200)
    expect((await put()).statusCode).toBe(429)
  })
})
