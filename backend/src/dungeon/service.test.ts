import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { insertUsers } from '../test/fixtures.js'
import { dungeonModule } from '../games/dungeon.js'
import type { XpGainedMessage } from '../schema/lobby-ws.js'
import { startRun, type RunState } from '../shared/dungeon/run.js'
import type { MapRoom } from '../shared/dungeon/map.js'
import { DUNGEON_XP } from '../shared/progression.js'
import { DungeonXpService } from './service.js'

// A run that ended: Medium, 5 floors (an elite on floor 3), won or lost on the boss's floor
function ended(outcome: 'victory' | 'defeat', dev = false): RunState {
  const types: MapRoom['type'][] = ['fight', 'fight', 'elite', 'fight', 'boss']
  return {
    ...startRun({ difficulty: 'medium', floors: 5 }, 2, 1),
    map: { lanes: 1, floors: types.map(type => [{ lane: 0, type }]) },
    path: [0, 0, 0, 0, 0],
    cleared: outcome === 'victory' ? 5 : 4,
    scene: { phase: 'ended', outcome },
    dev,
  }
}
// What a won run pays each hero: 4 rooms, an elite and the boss, at Medium
const WON = 4 * DUNGEON_XP.room + DUNGEON_XP.elite + DUNGEON_XP.boss

describe.skipIf(!process.env.TEST_DATABASE_URL)('Dungeon run end: XP', { timeout: 30_000 }, () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  let pushed: { userId: string; msg: XpGainedMessage }[]
  let enabled: Set<string>
  let service: DungeonXpService
  let games = 0

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('dungeon_xp_test'))
    await insertUsers(db, [
      { id: 'lena', name: 'Lena' },
      { id: 'max', name: 'Max' },
      { id: 'off', name: 'Off' },
    ])
    service = new DungeonXpService({
      db,
      enabled: userId => Promise.resolve(enabled.has(userId)),
      push: (userId, msg) => void pushed.push({ userId, msg }),
      warn: () => undefined,
    })
  })
  afterAll(() => close())
  afterEach(async () => {
    await db.deleteFrom('xp_ledger').execute()
    await db.deleteFrom('user_progress').execute()
    await db.deleteFrom('season_progress').execute()
    await db.deleteFrom('game_sessions').execute()
  })
  beforeEach(() => {
    pushed = []
    enabled = new Set(['lena', 'max'])
  })

  type Seat = { userId: string | null; bot?: boolean; darts?: number }

  /** A finished Dungeon run stored as the engine stores one (the module's own seat stats), ended through the service. */
  async function finish(run: RunState, seats: Seat[], o: { invalidated?: boolean } = {}) {
    const id = `run${++games}`
    await db
      .insertInto('game_sessions')
      .values({
        id,
        owner_user_id: 'lena',
        board_db_id: null,
        game_id: 'dungeon',
        config: JSON.stringify(run.cfg),
        status: 'finished',
        finished_at: new Date(),
        ...(o.invalidated && { invalidated_at: new Date() }),
      })
      .execute()
    const results = dungeonModule.summarize(run, { totalDarts: seats.map(s => s.darts ?? 30), totalVisits: seats.map(() => 10) })
    await db
      .insertInto('game_players')
      .values(
        seats.map((s, seat) => ({
          session_id: id,
          seat,
          name: s.userId ?? 'Guest',
          user_id: s.userId,
          placement: 1,
          stats: JSON.stringify(results[seat].stats),
          throw_position: seat,
          controller_user_id: s.userId ?? 'lena',
          board_db_id: null,
          bot_level: s.bot ? 3 : null,
          bot_speed: s.bot ? 'normal' : null,
        })),
      )
      .execute()
    await service.onGameEnded({ sessionId: id, status: 'finished', gameId: 'dungeon' })
    return id
  }

  const paid = (userId: string) =>
    db.selectFrom('xp_ledger').select(['kind', 'source_id', 'amount']).where('user_id', '=', userId).orderBy('id').execute()
  const total = async (userId: string) =>
    (await db.selectFrom('season_progress').select('xp').where('user_id', '=', userId).executeTakeFirst())?.xp ?? 0

  it('pays every hero of a won run once, as a Dungeon run line, and tells their pages', async () => {
    const id = await finish(ended('victory'), [{ userId: 'lena' }, { userId: 'max' }])
    expect(await paid('lena')).toEqual([{ kind: 'dungeon', source_id: id, amount: WON }])
    expect(await paid('max')).toEqual([{ kind: 'dungeon', source_id: id, amount: WON }])
    expect(await total('lena')).toBe(WON)
    expect(pushed.map(p => p.userId).sort()).toEqual(['lena', 'max'])
    expect(pushed[0].msg).toMatchObject({
      type: 'xp.gained',
      sessionId: id,
      lines: [{ kind: 'dungeon', amount: WON }],
      total: WON,
      xpBefore: 0,
    })
  })

  it('pays nothing twice: the game ending again (a restart, a replay) changes nothing', async () => {
    const id = await finish(ended('victory'), [{ userId: 'lena' }])
    await service.onGameEnded({ sessionId: id, status: 'finished', gameId: 'dungeon' })
    expect(await paid('lena')).toHaveLength(1)
    expect(await total('lena')).toBe(WON)
    expect(pushed).toHaveLength(1)
  })

  it('a lost run pays less', async () => {
    await finish(ended('defeat'), [{ userId: 'lena' }])
    expect(await total('lena')).toBe((4 * DUNGEON_XP.room + DUNGEON_XP.elite) * DUNGEON_XP.defeat)
    expect(await total('lena')).toBeLessThan(WON)
  })

  it('a run a DEV shortcut resolved pays nobody', async () => {
    await finish(ended('victory', true), [{ userId: 'lena' }, { userId: 'max' }])
    expect(await paid('lena')).toEqual([])
    expect(await paid('max')).toEqual([])
    expect(pushed).toEqual([])
  })

  it('pays no guest and nobody in a run with a bot; a hero who threw no dart gets nothing', async () => {
    await finish(ended('victory'), [{ userId: 'lena' }, { userId: null }])
    expect(await total('lena')).toBe(WON)
    await db.deleteFrom('xp_ledger').execute()
    await db.deleteFrom('user_progress').execute()
    await db.deleteFrom('season_progress').execute()
    await finish(ended('victory'), [{ userId: 'lena' }, { userId: null, bot: true }])
    expect(await paid('lena')).toEqual([])
    await finish(ended('victory'), [{ userId: 'lena' }, { userId: 'max', darts: 0 }])
    expect(await total('lena')).toBe(WON)
    expect(await paid('max')).toEqual([])
  })

  it('pays only accounts with progression on, and nothing for an invalidated or aborted run', async () => {
    await finish(ended('victory'), [{ userId: 'off' }])
    expect(await paid('off')).toEqual([])
    await finish(ended('victory'), [{ userId: 'lena' }], { invalidated: true })
    await service.onGameEnded({ sessionId: 'nope', status: 'aborted', gameId: 'dungeon' })
    expect(await paid('lena')).toEqual([])
  })

  it("pays the day's first two runs in full, the next two half, then nothing", async () => {
    for (let i = 0; i < 6; i++) await finish(ended('victory'), [{ userId: 'lena' }])
    expect((await paid('lena')).map(r => r.amount)).toEqual([WON, WON, WON / 2, WON / 2])
  })
})
