import '../test/authByHeader.js'
import { useDbSingleton } from '../test/db.js'
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { insertUsers } from '../test/fixtures.js'
import { createMission } from '../db/missions.js'
import { setupFlags } from '../flags/index.js'
import { MissionSchema, type Difficulty, type Mission } from '../shared/missions/types.js'
import { slotStartAt } from '../shared/missionSets.js'
import { addDays } from '../shared/progression.js'
import { createFastify } from './fastify.js'
import { missionSetsApiPlugin } from './missionSets.js'

const mission = (difficulty: Difficulty = 'easy', name = 'Bulls'): Mission =>
  MissionSchema.parse({
    name,
    description: '',
    difficulty,
    order: 'any',
    onFail: 'retry',
    pause: true,
    rankBy: 'time',
    steps: [{ type: 'hit', targets: ['S20'], hits: 1, inARow: false, order: 'any' }],
  })

// Far ahead, so no slot of these weeks has gone live: Monday 2 Dec 2030
const MON = '2030-12-02'

describe.skipIf(!process.env.TEST_DATABASE_URL)('mission sets API', { timeout: 30_000 }, () => {
  let db: Kysely<Database>
  let close: () => Promise<void>

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('mission_sets_api_test'))
    useDbSingleton(db)
    await insertUsers(db, [
      { id: 'player', name: 'Pat' },
      { id: 'admin', name: 'Ada', role: 'admin' },
    ])
    await setupFlags(new Set(['missions.enabled', 'missions.sets.enabled']))
  })
  afterAll(async () => {
    await setupFlags(new Set())
    await close()
  })
  afterEach(async () => {
    await db.deleteFrom('mission_slots').execute()
    await db.deleteFrom('missions').execute()
    await db.deleteFrom('admin_audit').execute()
  })

  function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, who: 'player' | 'admin', payload?: unknown) {
    const a = createFastify()
    a.register(missionSetsApiPlugin, { db })
    return a.inject({ method, url, headers: { 'x-user': who }, payload: payload as object })
  }
  const slotUrl = (period: string, difficulty: string, startsOn: string) =>
    `/api/admin/mission-sets/slots/${period}/${difficulty}/${startsOn}`
  const assign = (startsOn: string, missionId: string, difficulty = 'easy', period = 'daily') =>
    call('PUT', slotUrl(period, difficulty, startsOn), 'admin', { missionId, xp: null, liveAt: 'local' })
  const official = (difficulty: Difficulty = 'easy', name?: string) => createMission(db, null, mission(difficulty, name), 'public')

  it('shows the player the live sets, their clears and the streak', async () => {
    const today = slotStartAt('daily', 'local', new Date(), null)
    const [easy, hard] = [await official('easy', 'Warm-up'), await official('hard', 'Ton run')]
    await db
      .insertInto('mission_slots')
      .values([
        { period: 'daily', difficulty: 'easy', starts_on: today, mission_id: easy, xp: null, updated_by: null },
        { period: 'daily', difficulty: 'hard', starts_on: today, mission_id: hard, xp: 150, updated_by: null },
      ])
      .execute()
    await db
      .insertInto('mission_slot_plays')
      .values({
        period: 'daily',
        difficulty: 'easy',
        starts_on: today,
        user_id: 'player',
        cleared_at: new Date(),
        time_ms: 72_000,
        darts: 14,
        xp: 30,
      })
      .execute()
    const res = await call('GET', '/api/missions/sets', 'player')
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.streak).toBe(1)
    expect(body.daily.bonus).toBe(100)
    expect(body.daily.bonusEarned).toBe(false)
    expect(body.daily.endsAt).toBe(`${addDays(today, 1)}T00:00:00.000Z`)
    expect(
      body.daily.slots.map((s: { difficulty: string; xp: number; mission: { mission: { name: string } } }) => [
        s.difficulty,
        s.xp,
        s.mission.mission.name,
      ]),
    ).toEqual([
      ['easy', 30, 'Warm-up'],
      ['hard', 150, 'Ton run'],
    ])
    expect(body.daily.slots[0].clear).toMatchObject({ timeMs: 72_000, darts: 14, xp: 30 })
    expect(body.daily.slots[1].clear).toBeNull()
    expect(body.weekly.slots).toEqual([])
  })

  it('keeps the schedule to admins and to its rules', async () => {
    const easy = await official('easy')
    expect((await call('PUT', slotUrl('daily', 'easy', MON), 'player', { missionId: easy, xp: null, liveAt: 'local' })).statusCode).toBe(
      403,
    )
    expect((await assign(addDays(MON, 1), easy, 'easy', 'weekly')).json()).toEqual({ error: 'not a start' })
    expect((await assign('2020-01-01', easy)).json()).toEqual({ error: 'started' })
    expect((await assign(MON, easy, 'hard')).json()).toEqual({ error: 'difficulty' })
    const own = await createMission(db, 'player', mission(), 'friends')
    expect((await assign(MON, own)).json()).toEqual({ error: 'not in pool' })
    expect((await assign(MON, easy)).statusCode).toBe(204)
    expect((await assign(addDays(MON, 29), easy)).json()).toEqual({ error: 'too recent' })
    expect((await assign(addDays(MON, 30), easy)).statusCode).toBe(204)
  })

  it('lists, swaps, empties and auto-fills slots, with an audit row each', async () => {
    const [a, b] = [await official('easy', 'A'), await official('easy', 'B')]
    await assign(MON, a)
    await assign(addDays(MON, 1), b)
    expect(
      (
        await call('POST', '/api/admin/mission-sets/swap', 'admin', {
          a: { period: 'daily', difficulty: 'easy', startsOn: MON },
          b: { period: 'daily', difficulty: 'easy', startsOn: addDays(MON, 1) },
        })
      ).statusCode,
    ).toBe(204)
    const week = (await call('GET', `/api/admin/mission-sets?from=${MON}&to=${addDays(MON, 6)}`, 'admin')).json()
    expect(week.slots.map((s: { startsOn: string; mission: { id: string } }) => [s.startsOn, s.mission.id])).toEqual([
      [MON, b],
      [addDays(MON, 1), a],
    ])
    expect(week.rewards.weekly).toEqual({ easy: 150, medium: 300, hard: 600, bonus: 500 })
    expect((await call('DELETE', slotUrl('daily', 'easy', MON), 'admin')).statusCode).toBe(204)
    // Only b fits, on the emptied Monday; Wednesday is too close to both
    const filled = (await call('POST', '/api/admin/mission-sets/auto-fill', 'admin', { from: MON, to: addDays(MON, 2) })).json().filled
    expect(filled).toEqual([{ period: 'daily', difficulty: 'easy', startsOn: MON }])
    const audit = (await call('GET', '/api/admin/mission-sets/audit', 'admin')).json().entries
    expect(audit.map((e: { action: string }) => e.action)).toEqual([
      'missions.slot.autofill',
      'missions.slot.remove',
      'missions.slot.swap',
      'missions.slot.swap',
      'missions.slot.set',
      'missions.slot.set',
    ])
  })

  it('saves the reward defaults and shows the pool with its slot dates', async () => {
    const rewards = { daily: { easy: 10, medium: 20, hard: 30, bonus: 40 }, weekly: { easy: 50, medium: 60, hard: 70, bonus: 80 } }
    expect((await call('PUT', '/api/admin/mission-sets/rewards', 'admin', rewards)).statusCode).toBe(204)
    expect((await call('GET', `/api/admin/mission-sets?from=${MON}&to=${MON}`, 'admin')).json().rewards).toEqual(rewards)
    const [easy] = [await official('easy'), await official('expert')]
    await assign(MON, easy)
    const pool = (await call('GET', '/api/admin/mission-sets/pool', 'admin')).json().missions
    expect(pool).toEqual([
      expect.objectContaining({ card: expect.objectContaining({ id: easy }), games: 0, clearRate: null, dates: [MON] }),
    ])
    await call('PUT', '/api/admin/mission-sets/rewards', 'admin', {
      daily: { easy: 30, medium: 60, hard: 120, bonus: 100 },
      weekly: { easy: 150, medium: 300, hard: 600, bonus: 500 },
    })
  })
})
