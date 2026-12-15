// The game mode stats pages' queries: which of a player's games of a mode they read, and how many per mode.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { sql, type Kysely } from 'kysely'
import type { Database } from './schema.js'
import { openTestSchema } from './testSchema.js'
import { finishGameSession, insertGameSession } from './queries.js'
import { countStatGames, listStatGames } from './history.js'
import { invalidateGame } from './adminGames.js'
import { insertUsers } from '../test/fixtures.js'

describe.skipIf(!process.env.TEST_DATABASE_URL)('stat games', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('stat_games'))
    await insertUsers(db, [
      { id: 'ann', name: 'Ann', emailVerified: true },
      { id: 'bob', name: 'Bob', emailVerified: true },
    ])
  })
  afterAll(async () => {
    await close()
  })
  beforeEach(async () => {
    await sql`TRUNCATE game_sessions CASCADE`.execute(db)
  })

  /** A finished game of `mode`, Ann against Bob, Ann winning; `config` changes its rules. */
  async function game(id: string, mode: string, finished: string, config: object = {}) {
    const player = (user: string, name: string) => ({
      name,
      user_id: user,
      controller_user_id: user,
      board_db_id: null,
      bot_level: null,
      bot_speed: null,
    })
    const players = [player('ann', 'Ann'), player('bob', 'Bob')]
    await insertGameSession(db, {
      id,
      owner_user_id: 'ann',
      board_db_id: null,
      game_id: mode,
      game_version: 1,
      rng_seed: 0,
      config,
      players,
    })
    await finishGameSession(
      db,
      id,
      new Date(finished),
      players.map((_, i) => ({ placement: i + 1, stats: {}, throwPosition: i, forfeited: false })),
    )
  }

  it('lists the player’s games of one mode, newest first, only since the period’s start, leaving out the ones that don’t count', async () => {
    await game('a', 'cricket', '2026-11-01T20:00:00Z')
    await game('b', 'cricket', '2026-11-03T20:00:00Z')
    await game('c', 'x01', '2026-11-04T20:00:00Z')
    await game('d', 'cricket', '2026-11-05T20:00:00Z')
    await invalidateGame(db, 'd', 'ann', null)
    await game('e', 'cricket', '2026-11-06T20:00:00Z', { handicaps: [] })
    expect((await listStatGames(db, 'ann', 'cricket')).map(g => g.id)).toEqual(['b', 'a'])
    expect((await listStatGames(db, 'ann', 'cricket', new Date('2026-11-02T00:00:00Z'))).map(g => g.id)).toEqual(['b'])
    expect((await listStatGames(db, 'bob', 'cricket'))[0]).toMatchObject({ id: 'b', mySeat: 1, seats: [{ name: 'Ann' }, { name: 'Bob' }] })
  })

  it('counts the player’s games per mode asked for', async () => {
    await game('a', 'cricket', '2026-11-01T20:00:00Z')
    await game('b', 'cricket', '2026-11-03T20:00:00Z')
    await game('c', 'x01', '2026-11-04T20:00:00Z')
    await game('d', 'atc', '2026-11-04T20:00:00Z')
    expect(await countStatGames(db, 'ann', ['x01', 'cricket'])).toEqual(
      new Map([
        ['cricket', 2],
        ['x01', 1],
      ]),
    )
    expect(await countStatGames(db, 'ann', ['x01', 'cricket'], new Date('2026-11-02T00:00:00Z'))).toEqual(
      new Map([
        ['cricket', 1],
        ['x01', 1],
      ]),
    )
  })
})
