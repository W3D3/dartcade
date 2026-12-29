import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { insertUsers } from '../test/fixtures.js'
import { createMission, updateMission } from '../db/missions.js'
import { MISSION_REWARDS_PER_DAY, MISSION_XP } from '../shared/progression.js'
import { MissionSchema, type Mission, type MissionVisibility } from '../shared/missions/types.js'
import { MissionService } from './service.js'

const mission = (o: Partial<Mission> = {}): Mission =>
  MissionSchema.parse({
    name: 'Twenties',
    description: '',
    difficulty: 'medium',
    order: 'any',
    onFail: 'retry',
    pause: true,
    rankBy: 'time',
    // Three S20s in a row: the steps rate it medium, as labelled
    steps: [{ type: 'hit', targets: ['S20'], hits: 3, inARow: true, order: 'any' }],
    ...o,
  })

describe.skipIf(!process.env.TEST_DATABASE_URL)('mission game end: bests and XP', { timeout: 30_000 }, () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  let service: MissionService
  let games = 0

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('missions_service_test'))
    await insertUsers(db, [
      { id: 'author', name: 'Ann' },
      { id: 'player', name: 'Pat' },
    ])
    service = new MissionService({ db, setsEnabled: () => Promise.resolve(false), push: () => undefined, warn: () => undefined })
  })
  afterAll(() => close())
  afterEach(async () => {
    await db.deleteFrom('missions').execute()
    await db.deleteFrom('xp_ledger').execute()
    await db.deleteFrom('user_progress').execute()
    await db.deleteFrom('season_progress').execute()
    await db.deleteFrom('game_sessions').execute()
  })

  /** A finished mission game of `userId`'s, as the engine stores one, ended through the service. */
  async function finish(
    missionId: string,
    userId: string,
    o: { completed?: boolean; test?: boolean; timeMs?: number; darts?: number } = {},
  ) {
    const id = `g${++games}`
    await db
      .insertInto('game_sessions')
      .values({
        id,
        owner_user_id: userId,
        board_db_id: null,
        game_id: 'mission',
        config: JSON.stringify({ missionId, test: o.test ?? false, mission: mission(), highscores: [], bests: {} }),
        status: 'finished',
        finished_at: new Date(),
      })
      .execute()
    const stats = { completed: (o.completed ?? true) ? 1 : 0, stepsDone: 1, steps: 1, timeMs: o.timeMs ?? 60_000, darts: o.darts ?? 10 }
    await db
      .insertInto('game_players')
      .values({
        session_id: id,
        seat: 0,
        name: 'P',
        user_id: userId,
        placement: 1,
        stats: JSON.stringify(stats),
        throw_position: 0,
        controller_user_id: userId,
        board_db_id: null,
        bot_level: null,
      })
      .execute()
    await service.onGameEnded({ sessionId: id, status: 'finished', gameId: 'mission' })
    return id
  }

  const paid = (userId: string) =>
    db.selectFrom('xp_ledger').select(['kind', 'source_id', 'amount']).where('user_id', '=', userId).execute()
  const best = (missionId: string, userId: string) =>
    db
      .selectFrom('mission_bests')
      .select(['time_ms', 'darts'])
      .where('mission_id', '=', missionId)
      .where('user_id', '=', userId)
      .executeTakeFirst()
  const make = (visibility: MissionVisibility = 'public', author = 'author') => createMission(db, author, mission(), visibility)

  it("pays an official mission's completion like anyone else's, by its difficulty", async () => {
    const id = await createMission(db, null, mission(), 'public')
    await finish(id, 'player')
    expect(await paid('player')).toEqual([{ kind: 'mission', source_id: id, amount: MISSION_XP.medium }])
  })

  it('pays the first completion only, and keeps the best run', async () => {
    const id = await make()
    await finish(id, 'player', { timeMs: 90_000 })
    await finish(id, 'player', { timeMs: 70_000 })
    await finish(id, 'player', { timeMs: 80_000 })
    expect(await paid('player')).toEqual([{ kind: 'mission', source_id: id, amount: MISSION_XP.medium }])
    expect(await best(id, 'player')).toEqual({ time_ms: 70_000, darts: 10 })
    const progress = await db.selectFrom('season_progress').select('xp').where('user_id', '=', 'player').executeTakeFirst()
    expect(progress?.xp).toBe(MISSION_XP.medium)
  })

  it('an edit of the rules clears the highscores; one of the name keeps them', async () => {
    const id = await make()
    await finish(id, 'player')
    await updateMission(db, id, mission({ name: 'Renamed', description: 'New words' }), 'public')
    expect(await best(id, 'player')).toBeDefined()
    await updateMission(db, id, mission({ steps: [{ type: 'hit', targets: ['S19'], hits: 3, inARow: true, order: 'any' }] }), 'public')
    expect(await best(id, 'player')).toBeUndefined()
  })

  it('pays the run by the mission it played, not by an edit made since', async () => {
    const id = await make()
    await updateMission(
      db,
      id,
      mission({ difficulty: 'expert', rankBy: 'darts', steps: [{ type: 'hit', targets: ['S20'], hits: 9, inARow: true, order: 'any' }] }),
      'public',
    )
    await finish(id, 'player', { timeMs: 50_000, darts: 20 })
    await finish(id, 'player', { timeMs: 60_000, darts: 10 })
    expect(await paid('player')).toEqual([{ kind: 'mission', source_id: id, amount: MISSION_XP.medium }])
    // Runs of the rules before the edit don't go into the fresh highscores
    expect(await best(id, 'player')).toBeUndefined()
  })

  it('pays nothing for your own mission, but keeps your best', async () => {
    const id = await make('public', 'player')
    await finish(id, 'player')
    expect(await paid('player')).toEqual([])
    expect(await best(id, 'player')).toBeDefined()
  })

  it('a test run or a failed run leaves no best and pays nothing', async () => {
    const id = await make()
    await finish(id, 'player', { test: true })
    await finish(id, 'player', { completed: false })
    expect(await paid('player')).toEqual([])
    expect(await best(id, 'player')).toBeUndefined()
  })

  it('pays at most the daily cap of missions; the rest still keep their best', async () => {
    const ids = []
    for (let i = 0; i <= MISSION_REWARDS_PER_DAY; i++) ids.push(await make())
    for (const id of ids) await finish(id, 'player')
    expect((await paid('player')).length).toBe(MISSION_REWARDS_PER_DAY)
    expect(await best(ids[MISSION_REWARDS_PER_DAY], 'player')).toBeDefined()
  })

  it('pays and ranks each player of a game of several on their own', async () => {
    const id = await make()
    const game = await finish(id, 'player', { timeMs: 50_000 })
    // The author plays along in seat 1: their best is kept, never paid; a failed guest seat pays nobody
    await db
      .insertInto('game_players')
      .values([
        {
          session_id: game,
          seat: 1,
          name: 'A',
          user_id: 'author',
          placement: 2,
          stats: JSON.stringify({ completed: 1, stepsDone: 1, steps: 1, timeMs: 70_000, darts: 12 }),
          throw_position: 1,
          controller_user_id: 'author',
          board_db_id: null,
          bot_level: null,
        },
        {
          session_id: game,
          seat: 2,
          name: 'Guest',
          user_id: null,
          placement: 3,
          stats: JSON.stringify({ completed: 0, stepsDone: 0, steps: 1, timeMs: 0, darts: 3 }),
          throw_position: 2,
          controller_user_id: 'author',
          board_db_id: null,
          bot_level: null,
        },
      ])
      .execute()
    await db.deleteFrom('mission_bests').execute()
    await db.deleteFrom('xp_ledger').execute()
    await service.onGameEnded({ sessionId: game, status: 'finished', gameId: 'mission' })
    expect(await paid('player')).toEqual([{ kind: 'mission', source_id: id, amount: MISSION_XP.medium }])
    expect(await paid('author')).toEqual([])
    expect(await best(id, 'author')).toEqual({ time_ms: 70_000, darts: 12 })
    expect(await best(id, 'player')).toEqual({ time_ms: 50_000, darts: 10 })
  })

  it('a game of no mission game, or aborted, is not its business', async () => {
    const id = await make()
    await service.onGameEnded({ sessionId: 'nope', status: 'finished', gameId: 'x01' })
    await service.onGameEnded({ sessionId: 'nope', status: 'aborted', gameId: 'mission' })
    expect(await best(id, 'player')).toBeUndefined()
  })
})
