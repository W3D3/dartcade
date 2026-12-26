import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { sql, type Kysely } from 'kysely'
import { createDb } from './index.js'
import { runMigrations, insertGameSession, finishGameSession, abortGameSession, insertBoard } from './queries.js'
import { listFinishedGames, getStatRows, getViewableGame, getBestStat } from './history.js'
import type { Database } from './schema.js'
import { insertUsers } from '../test/fixtures.js'
import { getXpGame } from './progression.js'

const url = process.env.TEST_DATABASE_URL ?? ''
// Own schema: Vitest runs test files in parallel, and queries.test.ts wipes the shared tables
const SCHEMA = 'history_test'

describe.skipIf(!process.env.TEST_DATABASE_URL)('history queries', () => {
  let admin: Kysely<Database>
  let db: Kysely<Database>
  const t = (min: number) => new Date(Date.UTC(2026, 9, 1, 10, min))

  async function game(
    id: string,
    mode: string,
    owner: string,
    seats: { name: string; user_id: string | null; bot_level?: number }[],
    finishedAt: Date | 'abort' | 'active',
    board: string | null = null,
    forfeitedSeats: number[] = [],
    extraStats: Record<string, number>[] = [],
  ) {
    await insertGameSession(db, {
      id,
      owner_user_id: owner,
      board_db_id: board,
      game_id: mode,
      game_version: 1,
      rng_seed: 0,
      config: {},
      players: seats.map(s => ({
        ...s,
        controller_user_id: owner,
        board_db_id: null,
        bot_level: s.bot_level ?? null,
        bot_speed: s.bot_level == null ? null : 'normal',
      })),
    })
    if (finishedAt === 'abort') await abortGameSession(db, id, t(0))
    else if (finishedAt !== 'active')
      await finishGameSession(
        db,
        id,
        finishedAt,
        seats.map((_, i) => ({
          placement: i + 1,
          stats: { dartsThrown: 10 + i, ...extraStats[i] },
          throwPosition: seats.length - 1 - i,
          forfeited: forfeitedSeats.includes(i),
        })),
      )
  }

  beforeAll(async () => {
    admin = createDb(url)
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`).execute(admin)
    await sql.raw(`CREATE SCHEMA ${SCHEMA}`).execute(admin)
    db = createDb(`${url}${url.includes('?') ? '&' : '?'}options=-c%20search_path%3D${SCHEMA}`)
    await runMigrations(db)
    await insertUsers(db, [
      { id: 'u1', name: 'One', email: 'one@example.com' },
      { id: 'u2', name: 'Two', email: 'two@example.com' },
    ])
    await insertBoard(db, { id: 'b1', owner_user_id: 'u1', name: 'Living room', token_hash: 'h-b1' })
    await game(
      'x-1',
      'x01',
      'u1',
      [
        { name: 'One', user_id: 'u1' },
        { name: 'Guest', user_id: null },
      ],
      t(1),
      'b1',
      [1],
    )
    await game('a-1', 'atc', 'u1', [{ name: 'One', user_id: 'u1' }], t(2))
    await game(
      'x-2',
      'x01',
      'u1',
      [
        { name: 'One', user_id: 'u1' },
        { name: 'Guest', user_id: null },
      ],
      t(3),
    )
    await game('x-aborted', 'x01', 'u1', [{ name: 'One', user_id: 'u1' }], 'abort')
    await game('x-running', 'x01', 'u1', [{ name: 'One', user_id: 'u1' }], 'active')
    await game('x-other', 'x01', 'u2', [{ name: 'Two', user_id: 'u2' }], t(4))
  })

  afterAll(async () => {
    await db.destroy()
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`).execute(admin)
    await admin.destroy()
  })

  it('lists my finished games newest first, with seats and board', async () => {
    const { games, next } = await listFinishedGames(db, 'u1', { limit: 10, after: null })
    expect(games.map(g => g.id)).toEqual(['x-2', 'a-1', 'x-1'])
    expect(next).toBeNull()
    expect(games[2]).toMatchObject({ board: { id: 'b1', name: 'Living room' }, mySeat: 0, finished_at: t(1) })
    expect(games[2].seats.map(s => [s.name, s.placement, s.throw_position, s.stats, s.forfeited])).toEqual([
      ['One', 1, 1, { dartsThrown: 10 }, false],
      ['Guest', 2, 0, { dartsThrown: 11 }, true],
    ])
  })

  it("carries each member's picture; none for a guest", async () => {
    await db.updateTable('user').set({ avatar_kind: 'upload', avatar_version: 3 }).where('id', '=', 'u1').execute()
    try {
      const game = await getViewableGame(db, 'x-1', 'u1')
      expect(game?.seats.map(s => s.avatar)).toEqual([{ kind: 'upload', version: 3 }, { kind: 'none' }])
    } finally {
      await db.updateTable('user').set({ avatar_kind: 'none', avatar_version: 0 }).where('id', '=', 'u1').execute()
    }
  })

  it('filters by mode and pages with the cursor', async () => {
    const p1 = await listFinishedGames(db, 'u1', { mode: 'x01', limit: 1, after: null })
    expect(p1.games.map(g => g.id)).toEqual(['x-2'])
    const p2 = await listFinishedGames(db, 'u1', { mode: 'x01', limit: 1, after: p1.next })
    expect(p2.games.map(g => g.id)).toEqual(['x-1'])
    expect(p2.next).toBeNull()
  })

  it('stat rows: my seat, placed games since the date, seat count', async () => {
    const rows = await getStatRows(db, 'u1', t(2))
    expect(rows.map(r => [r.mode, r.placement, r.seats, r.stats])).toEqual(
      expect.arrayContaining([
        ['atc', 1, 1, { dartsThrown: 10 }],
        ['x01', 1, 2, { dartsThrown: 10 }],
      ]),
    )
    expect(rows).toHaveLength(2)
  })

  it('best stat: my highest value of a stat in a mode, with its date', async () => {
    await game('p-1', 'p121', 'u1', [{ name: 'One', user_id: 'u1' }], t(6), null, [], [{ highestMade: 131 }])
    await game('p-2', 'p121', 'u1', [{ name: 'One', user_id: 'u1' }], t(7), null, [], [{ highestMade: 124 }])
    await game('p-other', 'p121', 'u2', [{ name: 'Two', user_id: 'u2' }], t(8), null, [], [{ highestMade: 140 }])
    expect(await getBestStat(db, 'u1', 'p121', 'highestMade')).toEqual({ value: 131, finishedAt: t(6), gameId: 'p-1' })
    expect(await getBestStat(db, 'u1', 'p121', 'nope')).toBeNull()
    expect(await getBestStat(db, 'u1', 'atc', 'highestMade')).toBeNull()

    // A game finished without a placement (e.g. from before game history existed) is excluded,
    // even with a higher value, the same as getStatRows and listFinishedGames
    await game('p-noplacement', 'p121', 'u1', [{ name: 'One', user_id: 'u1' }], t(9), null, [], [{ highestMade: 999 }])
    await db.updateTable('game_players').set({ placement: null }).where('session_id', '=', 'p-noplacement').execute()
    expect(await getBestStat(db, 'u1', 'p121', 'highestMade')).toEqual({ value: 131, finishedAt: t(6), gameId: 'p-1' })

    // Tied best value: the earlier finishedAt wins
    await game('p-tie-1', 'p121', 'u1', [{ name: 'One', user_id: 'u1' }], t(10), null, [], [{ tieStat: 150 }])
    await game('p-tie-2', 'p121', 'u1', [{ name: 'One', user_id: 'u1' }], t(11), null, [], [{ tieStat: 150 }])
    expect(await getBestStat(db, 'u1', 'p121', 'tieStat')).toEqual({ value: 150, finishedAt: t(10), gameId: 'p-tie-1' })
  })

  it('an invalidated game stays in my history and details, marked, but not in stats or best values', async () => {
    const mark = (at: Date | null) => db.updateTable('game_sessions').set({ invalidated_at: at }).where('id', '=', 'p-1').execute()
    await mark(t(20))
    const { games } = await listFinishedGames(db, 'u1', { mode: 'p121', limit: 10, after: null })
    expect(games.filter(g => g.id === 'p-1' || g.id === 'p-2').map(g => [g.id, g.invalidated])).toEqual([
      ['p-2', false],
      ['p-1', true],
    ])
    expect((await getViewableGame(db, 'p-1', 'u1'))?.invalidated).toBe(true)
    expect(await getBestStat(db, 'u1', 'p121', 'highestMade')).toEqual({ value: 124, finishedAt: t(7), gameId: 'p-2' })
    expect((await getStatRows(db, 'u1', t(0))).some(r => r.mode === 'p121' && r.finishedAt.getTime() === t(6).getTime())).toBe(false)
    await mark(null)
  })

  it('a handicapped game stays in my history but not in stats, best values or XP', async () => {
    const config = (c: object) => db.updateTable('game_sessions').set({ config: c }).where('id', '=', 'p-1').execute()
    const before = (await db.selectFrom('game_sessions').select('config').where('id', '=', 'p-1').executeTakeFirstOrThrow()).config
    await config({ ...(before as object), handicaps: [null, { startScore: 301 }] })
    const { games } = await listFinishedGames(db, 'u1', { mode: 'p121', limit: 10, after: null })
    expect(games.some(g => g.id === 'p-1')).toBe(true)
    expect(await getBestStat(db, 'u1', 'p121', 'highestMade')).toEqual({ value: 124, finishedAt: t(7), gameId: 'p-2' })
    expect((await getStatRows(db, 'u1', t(0))).some(r => r.mode === 'p121' && r.finishedAt.getTime() === t(6).getTime())).toBe(false)
    expect(await getXpGame(db, 'p-1')).toBeUndefined()
    await config(before as object)
  })

  it('a game is viewable by its seats; private games are 404 for others until public', async () => {
    expect((await getViewableGame(db, 'x-1', 'u1'))?.mySeat).toBe(0)
    expect(await getViewableGame(db, 'x-1', 'u2')).toBeUndefined()
    await db.updateTable('game_sessions').set({ visibility: 'public' }).where('id', '=', 'x-1').execute()
    expect((await getViewableGame(db, 'x-1', 'u2'))?.mySeat).toBeNull()
    expect(await getViewableGame(db, 'x-aborted', 'u1')).toBeUndefined()
    expect(await getViewableGame(db, 'x-running', 'u1')).toBeUndefined()
  })

  it("carries a bot seat's level; null for members and guests", async () => {
    await game(
      'x-bot',
      'x01',
      'u2',
      [
        { name: 'Two', user_id: 'u2' },
        { name: 'Bot Lvl 4', user_id: null, bot_level: 4 },
        { name: 'Guest', user_id: null },
      ],
      t(5),
    )
    const g = await getViewableGame(db, 'x-bot', 'u2')
    expect(g?.seats.map(s => [s.name, s.bot_level])).toEqual([
      ['Two', null],
      ['Bot Lvl 4', 4],
      ['Guest', null],
    ])
    const { games } = await listFinishedGames(db, 'u2', { limit: 10, after: null })
    expect(games.find(x => x.id === 'x-bot')?.seats.map(s => s.bot_level)).toEqual([null, 4, null])
  })
})
