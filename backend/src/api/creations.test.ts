import '../test/authByHeader.js'
import { useDbSingleton } from '../test/db.js'
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { insertUsers } from '../test/fixtures.js'
import { createMission } from '../db/missions.js'
import { createCourse, createHole, publishCourse } from '../db/minigolfCourses.js'
import { setupFlags } from '../flags/index.js'
import { MissionSchema } from '../shared/missions/types.js'
import type { Hole } from '../shared/minigolf/types.js'
import { createFastify } from './fastify.js'
import { creationsApiPlugin } from './creations.js'

const mission = MissionSchema.parse({
  name: 'Twenties',
  description: '',
  difficulty: 'easy',
  order: 'any',
  onFail: 'retry',
  pause: true,
  rankBy: 'time',
  steps: [{ type: 'hit', targets: ['S20'], hits: 3, inARow: false, order: 'any' }],
})

const hole = (name: string): Hole => ({
  id: name,
  name,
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

const ALL = ['create.enabled', 'missions.enabled', 'minigolf.userCourses.enabled']

describe.skipIf(!process.env.TEST_DATABASE_URL)('creations API', { timeout: 20_000 }, () => {
  let db: Kysely<Database>
  let close: () => Promise<void>

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('creations_api_test'))
    useDbSingleton(db)
    await insertUsers(db, [
      { id: 'owner', name: 'Olive' },
      { id: 'friend', name: 'Fred' },
      { id: 'stranger', name: 'Stan' },
      { id: 'admin', name: 'Ada', role: 'admin' },
    ])
    await db.insertInto('friendships').values({ id: 'f1', requester_id: 'owner', addressee_id: 'friend', status: 'accepted' }).execute()
  })
  afterAll(async () => {
    await setupFlags(new Set())
    await close()
  })
  afterEach(async () => {
    await db.deleteFrom('game_sessions').execute()
    await db.deleteFrom('missions').execute()
    await db.deleteFrom('minigolf_courses').execute()
    await db.deleteFrom('minigolf_holes').execute()
  })

  const get = (who: string) => {
    const a = createFastify()
    a.register(creationsApiPlugin, { db })
    return a.inject({ method: 'GET', url: '/api/creations', headers: { 'x-user': who } })
  }

  async function seed() {
    const mine = await createMission(db, 'owner', mission, 'private')
    const shared = await createMission(db, 'friend', mission, 'friends')
    await createMission(db, 'friend', mission, 'private')
    await createMission(db, 'stranger', mission, 'public')
    const h = await createHole(db, hole('Switchback'), 'owner')
    await createHole(db, hole('Other'), 'stranger')
    const official = await createHole(db, hole('Official'), null)
    const course = await createCourse(db, { name: 'Friday Nine', description: '', difficulty: 1, holeIds: [h.id] }, 'owner')
    await db
      .insertInto('game_sessions')
      .values([1, 2].map(i => ({ id: `g${i}`, game_id: 'minigolf', config: JSON.stringify({ course: course.id }), status: 'finished' })))
      .execute()
    return { mine, shared, hole: h.id, official: official.id, course: course.id }
  }

  it('is absent while create.enabled is off', async () => {
    await setupFlags(new Set(ALL.filter(f => f !== 'create.enabled')))
    expect((await get('owner')).statusCode).toBe(404)
  })

  it("lists the user's own creations and the missions friends share", async () => {
    await setupFlags(new Set(ALL))
    const ids = await seed()
    const res = await get('owner')
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.missions.map((m: { id: string }) => m.id)).toEqual([ids.mine])
    expect(body.sharedMissions.map((m: { id: string }) => m.id)).toEqual([ids.shared])
    expect(body.holes).toMatchObject([{ id: ids.hole, usedBy: 1 }])
    expect(body.courses).toMatchObject([{ id: ids.course, draft: { name: 'Friday Nine' } }])
    expect(body.coursePlays).toEqual({ [ids.course]: 2 })
  })

  it("gives an admin the official holes and courses and the admin's own, never another player's", async () => {
    await setupFlags(new Set(ALL))
    const ids = await seed()
    const own = await createHole(db, hole('Admin own'), 'admin')
    const ownCourse = await createCourse(db, { name: 'Admin nine', description: '', difficulty: 1, holeIds: [own.id] }, 'admin')
    const body = (await get('admin')).json()
    expect(body.holes.map((h: { id: string }) => h.id).sort()).toEqual([ids.official, own.id].sort())
    expect(body.courses.map((c: { id: string }) => c.id)).toEqual([ownCourse.id])
  })

  it("shares a friend's published course and its holes, never a stranger's or a draft", async () => {
    await setupFlags(new Set(ALL))
    const lane = await createHole(db, hole('Lane'), 'friend')
    const theirs = await createCourse(db, { name: 'Pals', description: '', difficulty: 1, holeIds: [lane.id] }, 'friend')
    await publishCourse(db, theirs.id, 'friends')
    await createCourse(db, { name: 'Draft', description: '', difficulty: 1, holeIds: [lane.id] }, 'friend')
    const far = await createHole(db, hole('Far'), 'stranger')
    const open = await createCourse(db, { name: 'Open', description: '', difficulty: 1, holeIds: [far.id] }, 'stranger')
    await publishCourse(db, open.id, 'public')
    const body = (await get('owner')).json()
    expect(body.sharedCourses).toMatchObject([{ id: theirs.id, visibility: 'friends', authorName: 'Fred', published: { name: 'Pals' } }])
    expect(body.sharedHoles).toMatchObject([{ id: lane.id, published: { name: 'Lane' }, draft: null }])
  })

  it('leaves out each kind while its own flag is off', async () => {
    await setupFlags(new Set(['create.enabled']))
    await seed()
    expect((await get('owner')).json()).toEqual({
      missions: [],
      sharedMissions: [],
      holes: [],
      courses: [],
      coursePlays: {},
      sharedCourses: [],
      sharedHoles: [],
    })
  })
})
