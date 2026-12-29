import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { insertUsers } from '../test/fixtures.js'
import { createMission } from '../db/missions.js'
import { unclearSession } from '../db/missionSets.js'
import { revokeGameXp } from '../db/progression.js'
import { MISSION_XP, addDays } from '../shared/progression.js'
import { slotStartAt, type SetDifficulty } from '../shared/missionSets.js'
import type { Period } from '../shared/progression.js'
import { MissionSchema, type Difficulty, type Mission } from '../shared/missions/types.js'
import type { XpGainedMessage } from '../schema/lobby-ws.js'
import { MissionService } from './service.js'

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

describe.skipIf(!process.env.TEST_DATABASE_URL)('mission game end: daily and weekly slots', { timeout: 30_000 }, () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  let sets = true
  const pushed: XpGainedMessage[] = []
  let service: MissionService
  let games = 0

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('mission_sets_service_test'))
    await insertUsers(db, [
      { id: 'author', name: 'Ann' },
      { id: 'player', name: 'Pat' },
    ])
    service = new MissionService({
      db,
      setsEnabled: () => Promise.resolve(sets),
      push: (_, m) => void pushed.push(m),
      warn: () => undefined,
    })
  })
  afterAll(() => close())
  afterEach(async () => {
    sets = true
    pushed.length = 0
    await db.deleteFrom('mission_slots').execute()
    await db.deleteFrom('missions').execute()
    await db.deleteFrom('xp_ledger').execute()
    await db.deleteFrom('user_progress').execute()
    await db.deleteFrom('season_progress').execute()
    await db.deleteFrom('game_sessions').execute()
  })

  /** A mission scheduled in the slot live now (the player has no time zone: UTC). */
  async function scheduled(difficulty: SetDifficulty, o: { period?: Period; xp?: number; startsOn?: string } = {}) {
    const id = await createMission(db, 'author', mission(difficulty, `${difficulty} one`), 'public')
    const period = o.period ?? 'daily'
    await db
      .insertInto('mission_slots')
      .values({
        period,
        difficulty,
        starts_on: o.startsOn ?? slotStartAt(period, 'local', new Date(), null),
        mission_id: id,
        xp: o.xp ?? null,
        updated_by: null,
      })
      .execute()
    return id
  }

  async function finish(missionId: string, o: { completed?: boolean } = {}) {
    const id = `g${++games}`
    await db
      .insertInto('game_sessions')
      .values({
        id,
        owner_user_id: 'player',
        board_db_id: null,
        game_id: 'mission',
        config: JSON.stringify({ missionId, test: false, mission: mission(), highscores: [], bests: {} }),
        status: 'finished',
        finished_at: new Date(),
      })
      .execute()
    await db
      .insertInto('game_players')
      .values({
        session_id: id,
        seat: 0,
        name: 'P',
        user_id: 'player',
        placement: 1,
        stats: JSON.stringify({ completed: (o.completed ?? true) ? 1 : 0, stepsDone: 1, steps: 1, timeMs: 72_000, darts: 14 }),
        throw_position: 0,
        controller_user_id: 'player',
        board_db_id: null,
        bot_level: null,
      })
      .execute()
    await service.onGameEnded({ sessionId: id, status: 'finished', gameId: 'mission' })
    return id
  }

  const ledger = () =>
    db.selectFrom('xp_ledger').select(['kind', 'source_id', 'amount']).where('user_id', '=', 'player').orderBy('id').execute()
  const plays = () =>
    db.selectFrom('mission_slot_plays').select(['difficulty', 'cleared_at', 'time_ms', 'darts', 'xp']).orderBy('difficulty').execute()

  it('a clear pays the slot’s XP instead of the mission’s, once, and tells the player', async () => {
    const id = await scheduled('easy')
    const g1 = await finish(id)
    await finish(id)
    expect(await ledger()).toEqual([{ kind: 'missionSet', source_id: g1, amount: 30 }])
    expect(await plays()).toEqual([{ difficulty: 'easy', cleared_at: expect.any(Date), time_ms: 72_000, darts: 14, xp: 30 }])
    expect(pushed).toEqual([
      expect.objectContaining({ sessionId: g1, total: 30, lines: [{ kind: 'missionSet', amount: 30, title: 'Bulls' }] }),
    ])
  })

  it('a failed run is a play but no clear; the slot’s own XP overrides the default', async () => {
    const id = await scheduled('hard', { xp: 200 })
    await finish(id, { completed: false })
    expect(await plays()).toEqual([{ difficulty: 'hard', cleared_at: null, time_ms: null, darts: null, xp: null }])
    expect(await ledger()).toEqual([])
    await finish(id)
    expect((await ledger()).map(r => r.amount)).toEqual([200])
  })

  it('clearing all three of a day pays the set bonus', async () => {
    const ids = [await scheduled('easy'), await scheduled('medium'), await scheduled('hard')]
    for (const id of ids) await finish(id)
    expect((await ledger()).map(r => [r.kind, r.amount])).toEqual([
      ['missionSet', 30],
      ['missionSet', 60],
      ['missionSet', 120],
      ['missionSetBonus', 100],
    ])
  })

  it('pays a set’s bonus once, even when an invalidated clear is made again', async () => {
    const ids = [await scheduled('easy'), await scheduled('medium'), await scheduled('hard')]
    const [first] = [await finish(ids[0] ?? ''), await finish(ids[1] ?? ''), await finish(ids[2] ?? '')]
    await db.transaction().execute(async trx => {
      await revokeGameXp(trx, first)
      await unclearSession(trx, first)
    })
    await finish(ids[0] ?? '')
    expect((await ledger()).filter(r => r.kind === 'missionSetBonus')).toHaveLength(1)
  })

  it('a weekly slot pays the weekly XP', async () => {
    const id = await scheduled('medium', { period: 'weekly' })
    await finish(id)
    expect((await ledger()).map(r => [r.kind, r.amount])).toEqual([['missionSet', 300]])
  })

  it('a slot of another day, or the flag off, leaves the mission’s own reward', async () => {
    const id = await scheduled('easy', { startsOn: addDays(slotStartAt('daily', 'local', new Date(), null), 1) })
    await finish(id)
    sets = false
    const other = await scheduled('medium')
    await finish(other)
    expect((await ledger()).map(r => [r.kind, r.amount])).toEqual([
      // One dart is easy, whatever the label (paidDifficulty)
      ['mission', MISSION_XP.easy],
      ['mission', MISSION_XP.easy],
    ])
    expect(await plays()).toEqual([])
  })

  it('an invalidated game takes its clear and XP back', async () => {
    const id = await scheduled('easy')
    const g = await finish(id)
    await db.transaction().execute(async trx => {
      await revokeGameXp(trx, g)
      await unclearSession(trx, g)
    })
    expect(await ledger()).toEqual([])
    expect((await plays())[0]?.cleared_at).toBeNull()
  })
})
