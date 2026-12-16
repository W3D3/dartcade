import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createDb } from './index.js'
import {
  runMigrations,
  insertGameSession,
  getActiveGameSessions,
  appendSessionEvent,
  getSessionEvents,
  insertGameDarts,
  finishGameSession,
  abortGameSession,
  hasActiveSessionOnBoard,
  insertBridgeEvent,
  insertPairingCode,
  getPairingCode,
  claimPairingCode,
  consumePairingToken,
  deletePairingCodesExpiredBefore,
  insertBoard,
  deleteBoard,
  searchUsers,
  getUsersByIds,
  getBoardByBigScreenTokenHash,
  claimBigScreenToken,
  clearBigScreenToken,
  setBigScreenMode,
  setBridgeChannel,
  getBoardById,
  gamesOnBoards,
} from './queries.js'
import { PairingCodeClaimedError } from './errors.js'
import type { Kysely } from 'kysely'
import type { Database } from './schema.js'
import { insertTournament, insertUsers } from '../test/fixtures.js'

const url = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/dartcade_test'

describe.skipIf(!process.env.TEST_DATABASE_URL)('DB integration', () => {
  let db: Kysely<Database>
  // A game's seats, in seat order
  const seatsOf = (sessionId: string) =>
    db.selectFrom('game_players').selectAll().where('session_id', '=', sessionId).orderBy('seat').execute()

  beforeAll(async () => {
    db = createDb(url)
    await runMigrations(db)
    await db.deleteFrom('game_darts').execute()
    await db.deleteFrom('game_session_events').execute()
    await db.deleteFrom('game_players').execute()
    await db.deleteFrom('game_sessions').execute()
    await db.deleteFrom('bridge_events').execute()
    await db.deleteFrom('pairing_codes').execute()
    await db.deleteFrom('boards').execute()
    // seed minimal user rows for FK
    await db.deleteFrom('user').execute()
    await insertUsers(db, [
      { id: 'u-test-1', name: 'Test', email: 'test@example.com' },
      { id: 'u-test-2', name: 'Test 2', email: 'test2@example.com' },
    ])
  })

  afterAll(async () => {
    await db.destroy()
  })

  describe('insertGameSession / getActiveGameSessions', () => {
    it('roundtrips a session', async () => {
      await insertBoard(db, {
        id: 'board-db-1',
        owner_user_id: 'u-test-1',
        name: 'Test Board',
        token_hash: 'hash-1',
      })
      await insertGameSession(db, {
        id: '01JTEST00000000000000000AA',
        owner_user_id: 'u-test-1',
        board_db_id: 'board-db-1',
        game_id: 'atc',
        game_version: 1,
        rng_seed: 0,
        config: { throwAgainOnAllHit: false },
        players: [
          { name: 'Alice', user_id: 'u-test-1', controller_user_id: 'u-test-1', board_db_id: null, bot_level: null, bot_speed: null },
          { name: 'Bob', user_id: null, controller_user_id: 'u-test-1', board_db_id: null, bot_level: null, bot_speed: null },
        ],
      })
      const rows = await getActiveGameSessions(db)
      expect(rows).toHaveLength(1)
      expect(rows[0].board_db_id).toBe('board-db-1')
      expect(rows[0].game_id).toBe('atc')
    })

    it('insertGameSession stores the session', async () => {
      const row = await db.selectFrom('game_sessions').selectAll().where('id', '=', '01JTEST00000000000000000AA').executeTakeFirst()
      expect(row).toBeDefined()
      expect(row!.id).toBe('01JTEST00000000000000000AA')
    })

    it('abortGameSession removes from active', async () => {
      await abortGameSession(db, '01JTEST00000000000000000AA', new Date())
      const rows = await getActiveGameSessions(db)
      expect(rows).toHaveLength(0)
    })

    it('roundtrips a bot seat alongside a human one: its level and speed are neither dropped nor leaked', async () => {
      await insertGameSession(db, {
        id: '01JTEST00000000000000000BT',
        owner_user_id: 'u-test-1',
        board_db_id: null,
        game_id: 'atc',
        game_version: 1,
        rng_seed: 0,
        config: {},
        players: [
          { name: 'Christoph', user_id: 'u-test-1', controller_user_id: 'u-test-1', board_db_id: null, bot_level: null, bot_speed: null },
          { name: 'Bot Lvl 5', user_id: null, controller_user_id: 'u-test-1', board_db_id: null, bot_level: 5, bot_speed: 'slow' },
        ],
      })
      const row = (await getActiveGameSessions(db)).find(s => s.id === '01JTEST00000000000000000BT')
      expect(row?.players.map(p => ({ name: p.name, bot_level: p.bot_level, bot_speed: p.bot_speed }))).toEqual([
        { name: 'Christoph', bot_level: null, bot_speed: null },
        { name: 'Bot Lvl 5', bot_level: 5, bot_speed: 'slow' },
      ])
    })
  })

  describe('a ranked game', () => {
    it('is stored with its rules, in one go with the session, and read back with them', async () => {
      const ranked = {
        mode: '1v1' as const,
        sides: [['u-test-1'], ['u-test-2']] as [string[], string[]],
        entries: {
          'u-test-1': { rating: 1200, rankIndex: null, matches: 0, stakes: null },
          'u-test-2': { rating: 1300, rankIndex: 12, matches: 9, stakes: { win: 14, loss: 18 } },
        },
        rules: { visitSeconds: 120, reserveSeconds: 300, manualEntry: false },
      }
      await insertGameSession(db, {
        id: '01JTEST00000000000000000RK',
        owner_user_id: 'u-test-1',
        board_db_id: null,
        game_id: 'x01',
        game_version: 1,
        rng_seed: 0,
        config: {},
        ranked,
        players: [
          { name: 'A', user_id: 'u-test-1', controller_user_id: 'u-test-1', board_db_id: null, bot_level: null, bot_speed: null },
          { name: 'B', user_id: 'u-test-2', controller_user_id: 'u-test-2', board_db_id: null, bot_level: null, bot_speed: null },
        ],
      })
      const row = (await getActiveGameSessions(db)).find(s => s.id === '01JTEST00000000000000000RK')
      expect(row?.ranked).toEqual(ranked)
    })

    it('logs a system input, which the event table now accepts', async () => {
      await db
        .insertInto('game_session_events')
        .values({
          session_id: '01JTEST00000000000000000RK',
          seq: 0,
          source: 'system',
          kind: 'clock.forfeit',
          data: '{}',
          created_at: new Date(),
        })
        .execute()
    })
  })

  describe('a tournament game', () => {
    it('is stored with its match and read back with it, so a restart rebuilds it as one', async () => {
      await db.deleteFrom('tournaments').where('id', '=', 't-queries').execute()
      await insertTournament(db, { id: 't-queries', status: 'running' })
      await db
        .insertInto('tournament_matches')
        .values({ id: 'tm-queries', tournament_id: 't-queries', bracket: 'main', round: 1, slot: 0, first_to: 1 })
        .execute()
      await insertGameSession(db, {
        id: '01JTEST00000000000000000TM',
        owner_user_id: 'u-test-1',
        board_db_id: null,
        game_id: 'x01',
        game_version: 1,
        rng_seed: 0,
        config: {},
        tournament_match_id: 'tm-queries',
        players: [{ name: 'Anna', user_id: null, controller_user_id: 'u-test-1', board_db_id: null, bot_level: null, bot_speed: null }],
      })
      const rows = await getActiveGameSessions(db)
      expect(rows.find(s => s.id === '01JTEST00000000000000000TM')?.tournament_match_id).toBe('tm-queries')
      expect(rows.find(s => s.id === '01JTEST00000000000000000RK')?.tournament_match_id).toBeNull()
    })
  })

  describe('insertBridgeEvent', () => {
    it('inserts and returns inserted=true', async () => {
      const ev = {
        bridge_id: 'bridge-1',
        boot_id: 'boot-1',
        seq: BigInt(1),
        board_id: 'board-hw-1',
        recv_wall: new Date(),
        kind: 'dart.detected',
        data: { index: 0 },
      }
      const r1 = await insertBridgeEvent(db, ev)
      expect(r1).toEqual({ inserted: true, id: expect.any(String) })
    })

    it('duplicate returns inserted=false', async () => {
      const ev = {
        bridge_id: 'bridge-1',
        boot_id: 'boot-1',
        seq: BigInt(1),
        board_id: 'board-hw-1',
        recv_wall: new Date(),
        kind: 'dart.detected',
        data: { index: 0 },
      }
      const r2 = await insertBridgeEvent(db, ev)
      expect(r2).toEqual({ inserted: false, id: null })
    })
  })

  describe('game history store', () => {
    const newGame = (id: string, board: string | null = null) =>
      insertGameSession(db, {
        id,
        owner_user_id: 'u-test-1',
        board_db_id: board,
        game_id: 'x01',
        game_version: 1,
        rng_seed: 7,
        config: { startScore: 301 },
        players: [
          { name: 'Test', user_id: 'u-test-1', controller_user_id: 'u-test-1', board_db_id: null, bot_level: null, bot_speed: null },
          { name: 'Guest', user_id: null, controller_user_id: 'u-test-1', board_db_id: null, bot_level: null, bot_speed: null },
        ],
      })

    it('stores seats and reads active games with them', async () => {
      await newGame('g-active')
      const active = (await getActiveGameSessions(db)).find(s => s.id === 'g-active')
      expect(active).toMatchObject({
        rng_seed: 7,
        game_version: 1,
        players: [
          { name: 'Test', user_id: 'u-test-1' },
          { name: 'Guest', user_id: null },
        ],
      })
      // game_sessions_one_active_per_owner (migration 005) allows only one active session per
      // owner; close this one out so later tests can create another for 'u-test-1'.
      await abortGameSession(db, 'g-active', new Date())
    })

    it('appends and reads the input log in order', async () => {
      await newGame('g-log')
      const at = new Date('2026-10-01T10:00:00.123Z')
      await appendSessionEvent(db, {
        session_id: 'g-log',
        seq: 1,
        source: 'user',
        kind: 'takeout',
        data: { type: 'takeout' },
        bridge_event_id: null,
        board_db_id: null,
        created_at: at,
      })
      await appendSessionEvent(db, {
        session_id: 'g-log',
        seq: 0,
        source: 'board',
        kind: 'visit.opened',
        data: { visit_id: 'v1' },
        bridge_event_id: null,
        board_db_id: null,
        created_at: at,
      })
      const events = await getSessionEvents(db, 'g-log')
      expect(events.map(e => [e.seq, e.kind])).toEqual([
        [0, 'visit.opened'],
        [1, 'takeout'],
      ])
      expect(events[1].data).toEqual({ type: 'takeout' })
      expect(events[0].created_at.toISOString()).toBe('2026-10-01T10:00:00.123Z')
      await abortGameSession(db, 'g-log', new Date())
    })

    it('inserts darts once', async () => {
      await newGame('g-darts')
      const row = {
        session_id: 'g-darts',
        visit: 0,
        dart_index: 0,
        seat: 0,
        leg: 0,
        phase: 'game' as const,
        segment: { name: 'T20', number: 20, bed: 'Triple', multiplier: 3 },
        coords: null,
        source: 'camera' as const,
        corrected: false,
        thrown_at: new Date(),
      }
      await insertGameDarts(db, [row])
      await insertGameDarts(db, [row])
      const n = await db
        .selectFrom('game_darts')
        .select(db.fn.countAll<string>().as('n'))
        .where('session_id', '=', 'g-darts')
        .executeTakeFirstOrThrow()
      expect(Number(n.n)).toBe(1)
      await abortGameSession(db, 'g-darts', new Date())
    })

    it('inserts more rows than fit in one statement (chunked)', async () => {
      await newGame('g-darts-many')
      const rowCount = 2500 // several chunks at the 1000-row chunk size
      const rows = Array.from({ length: rowCount }, (_, visit) => ({
        session_id: 'g-darts-many',
        visit,
        dart_index: 0,
        seat: 0,
        leg: 0,
        phase: 'game' as const,
        segment: { name: 'T20', number: 20, bed: 'Triple', multiplier: 3 },
        coords: null,
        source: 'camera' as const,
        corrected: false,
        thrown_at: new Date(),
      }))
      await insertGameDarts(db, rows)
      const n = await db
        .selectFrom('game_darts')
        .select(db.fn.countAll<string>().as('n'))
        .where('session_id', '=', 'g-darts-many')
        .executeTakeFirstOrThrow()
      expect(Number(n.n)).toBe(rowCount)
      await abortGameSession(db, 'g-darts-many', new Date())
    })

    it('finishes with placements and stats, aborts without', async () => {
      const at = new Date('2026-10-01T11:00:00.000Z')
      // Created and finished one at a time: game_sessions_one_active_per_owner (migration 005)
      // allows only one active session per owner at a time.
      await newGame('g-fin')
      await finishGameSession(db, 'g-fin', at, [
        { placement: 1, stats: { average: 60 }, throwPosition: 1, forfeited: false },
        { placement: 2, stats: { average: 40 }, throwPosition: 0, forfeited: false },
      ])
      await newGame('g-abort')
      await abortGameSession(db, 'g-abort', at)
      const fin = await db.selectFrom('game_sessions').selectAll().where('id', '=', 'g-fin').executeTakeFirstOrThrow()
      expect([fin.status, fin.finished_at?.toISOString()]).toEqual(['finished', at.toISOString()])
      const seats = await seatsOf('g-fin')
      expect(seats.map(s => [s.placement, s.stats, s.throw_position])).toEqual([
        [1, { average: 60 }, 1],
        [2, { average: 40 }, 0],
      ])
      const ab = await db.selectFrom('game_sessions').selectAll().where('id', '=', 'g-abort').executeTakeFirstOrThrow()
      expect(ab.status).toBe('aborted')
      expect((await seatsOf('g-abort')).every(s => s.placement === null)).toBe(true)
    })

    it('deleting a board keeps its finished games; a running game blocks it', async () => {
      await insertBoard(db, { id: 'board-hist', owner_user_id: 'u-test-1', name: 'B', token_hash: 'th-hist' })
      await newGame('g-on-board', 'board-hist')
      expect(await hasActiveSessionOnBoard(db, 'board-hist')).toBe(true)
      await finishGameSession(db, 'g-on-board', new Date(), [
        { placement: 1, stats: {}, throwPosition: 0, forfeited: false },
        { placement: 2, stats: {}, throwPosition: 1, forfeited: false },
      ])
      expect(await hasActiveSessionOnBoard(db, 'board-hist')).toBe(false)
      await deleteBoard(db, 'board-hist')
      const row = await db.selectFrom('game_sessions').select('board_db_id').where('id', '=', 'g-on-board').executeTakeFirstOrThrow()
      expect(row.board_db_id).toBeNull()
    })

    it('counts the finished games played on each board, by the game or a seat', async () => {
      await insertBoard(db, { id: 'board-count', owner_user_id: 'u-test-1', name: 'C', token_hash: 'th-count' })
      await insertBoard(db, { id: 'board-idle', owner_user_id: 'u-test-1', name: 'I', token_hash: 'th-idle' })
      const done = [
        { placement: 1, stats: {}, throwPosition: 0, forfeited: false },
        { placement: 2, stats: {}, throwPosition: 1, forfeited: false },
      ]
      await newGame('g-count-game', 'board-count')
      await finishGameSession(db, 'g-count-game', new Date(), done)
      await newGame('g-count-seat')
      await db.updateTable('game_players').set({ board_db_id: 'board-count' }).where('session_id', '=', 'g-count-seat').execute()
      await finishGameSession(db, 'g-count-seat', new Date(), done)
      await newGame('g-count-running', 'board-count')
      await newGame('g-count-invalid', 'board-count')
      await finishGameSession(db, 'g-count-invalid', new Date(), done)
      await db.updateTable('game_sessions').set({ invalidated_at: new Date() }).where('id', '=', 'g-count-invalid').execute()
      await abortGameSession(db, 'g-count-running', new Date())
      const counts = await gamesOnBoards(db, ['board-count', 'board-idle'])
      expect(Object.fromEntries(counts)).toEqual({ 'board-count': 2 })
    })

    it('deleting the creator keeps the game and nulls their seat', async () => {
      await insertUsers(db, [{ id: 'u-gone', name: 'Gone', email: 'gone@example.com' }])
      await insertGameSession(db, {
        id: 'g-gone',
        owner_user_id: 'u-gone',
        board_db_id: null,
        game_id: 'atc',
        game_version: 1,
        rng_seed: 0,
        config: {},
        players: [
          { name: 'Gone', user_id: 'u-gone', controller_user_id: 'u-test-1', board_db_id: null, bot_level: null, bot_speed: null },
          { name: 'Other', user_id: 'u-test-2', controller_user_id: 'u-test-1', board_db_id: null, bot_level: null, bot_speed: null },
        ],
      })
      await db.deleteFrom('user').where('id', '=', 'u-gone').execute()
      const row = await db.selectFrom('game_sessions').selectAll().where('id', '=', 'g-gone').executeTakeFirstOrThrow()
      expect(row.owner_user_id).toBeNull()
      const seats = await seatsOf('g-gone')
      expect(seats.map(s => s.user_id)).toEqual([null, 'u-test-2'])
    })
  })

  describe('pairing_codes queries', () => {
    const code = 'TESTCODE'
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000)

    it('insertPairingCode creates a pending row', async () => {
      await insertPairingCode(db, { code, expiresAt })
      const row = await getPairingCode(db, code)
      expect(row).toBeDefined()
      expect(row!.code).toBe(code)
      expect(row!.claimed_at).toBeNull()
      expect(row!.raw_token).toBeNull()
      expect(row!.board_id).toBeNull()
    })

    it('getPairingCode returns undefined for unknown code', async () => {
      const row = await getPairingCode(db, 'NOTEXIST')
      expect(row).toBeUndefined()
    })

    it('claimPairingCode sets claimed_at, raw_token, and board_id', async () => {
      await insertBoard(db, {
        id: 'board-pair-1',
        owner_user_id: 'u-test-1',
        name: 'Paired Board',
        token_hash: 'hash-pair-1',
      })
      await claimPairingCode(db, { code, rawToken: 'secret-token', boardId: 'board-pair-1' })
      const row = await getPairingCode(db, code)
      expect(row!.claimed_at).not.toBeNull()
      expect(row!.raw_token).toBe('secret-token')
      expect(row!.board_id).toBe('board-pair-1')
      // A second claim lost the race
      await expect(claimPairingCode(db, { code, rawToken: 'other', boardId: 'board-pair-1' })).rejects.toBeInstanceOf(
        PairingCodeClaimedError,
      )
    })

    it('consumePairingToken returns the token once, then null, and nulls raw_token', async () => {
      const first = await consumePairingToken(db, code)
      expect(first).toBe('secret-token')
      const second = await consumePairingToken(db, code)
      expect(second).toBeNull()
      const row = await getPairingCode(db, code)
      expect(row!.raw_token).toBeNull()
      expect(row!.claimed_at).not.toBeNull()
    })

    it('deletePairingCodesExpiredBefore drops codes expired before the cutoff, claimed or not', async () => {
      const hourAgo = new Date(Date.now() - 60 * 60 * 1000)
      await insertPairingCode(db, { code: 'OLDCODE1', expiresAt: new Date(hourAgo.getTime() - 1000) })
      await insertPairingCode(db, { code: 'OLDCODE2', expiresAt: new Date(hourAgo.getTime() - 1000) })
      await claimPairingCode(db, { code: 'OLDCODE2', rawToken: 'never-fetched', boardId: 'board-pair-1' })
      await insertPairingCode(db, { code: 'LAPSED01', expiresAt: new Date(Date.now() - 1000) })
      await deletePairingCodesExpiredBefore(db, hourAgo)
      expect(await getPairingCode(db, 'OLDCODE1')).toBeUndefined()
      expect(await getPairingCode(db, 'OLDCODE2')).toBeUndefined()
      // Expired just now: a bridge may still make its last poll
      expect(await getPairingCode(db, 'LAPSED01')).toBeDefined()
      expect(await getPairingCode(db, code)).toBeDefined()
    })
  })

  describe('multiplayer seats', () => {
    it("stores and reads back each seat's controller and board", async () => {
      await insertBoard(db, { id: 'mb-1', owner_user_id: 'u-test-1', name: 'Living room', token_hash: 'mb-1-hash' })
      await insertGameSession(db, {
        id: 'mp-1',
        owner_user_id: 'u-test-1',
        board_db_id: null,
        game_id: 'x01',
        game_version: 1,
        rng_seed: 1,
        config: {},
        players: [
          { name: 'Christoph', user_id: 'u-test-1', controller_user_id: 'u-test-1', board_db_id: 'mb-1', bot_level: null, bot_speed: null },
          { name: 'Guest', user_id: null, controller_user_id: 'u-test-1', board_db_id: null, bot_level: null, bot_speed: null },
        ],
      })
      const row = (await getActiveGameSessions(db)).find(s => s.id === 'mp-1')
      expect(row?.players).toEqual([
        {
          name: 'Christoph',
          user_id: 'u-test-1',
          controller_user_id: 'u-test-1',
          board_db_id: 'mb-1',
          board_name: 'Living room',
          bot_level: null,
          bot_speed: null,
        },
        {
          name: 'Guest',
          user_id: null,
          controller_user_id: 'u-test-1',
          board_db_id: null,
          board_name: null,
          bot_level: null,
          bot_speed: null,
        },
      ])
      expect(await hasActiveSessionOnBoard(db, 'mb-1')).toBe(true)
    })

    it('stores forfeited seats with the result', async () => {
      await finishGameSession(db, 'mp-1', new Date(), [
        { placement: 1, stats: {}, throwPosition: 0, forfeited: false },
        { placement: 2, stats: {}, throwPosition: 1, forfeited: true },
      ])
      const seats = await seatsOf('mp-1')
      expect(seats.map(s => s.forfeited)).toEqual([false, true])
    })

    it('records the board of a logged board event', async () => {
      await appendSessionEvent(db, {
        session_id: 'mp-1',
        seq: 0,
        source: 'board',
        kind: 'takeout.finished',
        data: {},
        bridge_event_id: null,
        board_db_id: 'mb-1',
        created_at: new Date(),
      })
      const row = await db.selectFrom('game_session_events').select('board_db_id').where('session_id', '=', 'mp-1').executeTakeFirst()
      expect(row?.board_db_id).toBe('mb-1')
    })
  })

  describe('users to play with', () => {
    it('finds the other account with exactly that name, any case, never yourself', async () => {
      await insertUsers(db, [{ id: 'u-sam', name: 'sam.180', email: 'sam@example.com' }])
      expect(await searchUsers(db, 'SAM.180', 'u-test-1')).toEqual([{ id: 'u-sam', name: 'sam.180' }])
      expect(await searchUsers(db, '@sam.180', 'u-test-1')).toEqual([{ id: 'u-sam', name: 'sam.180' }])
      expect(await searchUsers(db, 'sam', 'u-test-1')).toEqual([])
      expect(await searchUsers(db, 'sam@example.com', 'u-test-1')).toEqual([])
      expect(await searchUsers(db, 'sam.180', 'u-sam')).toEqual([])
    })

    it('reads accounts by id', async () => {
      const rows = await getUsersByIds(db, ['u-test-2', 'missing'])
      expect(rows).toEqual([{ id: 'u-test-2', name: 'Test 2' }])
    })
  })

  describe('big screen token', () => {
    it('finds a board by its hash until it is cleared, and rejects a bad mode', async () => {
      await insertBoard(db, { id: 'bs-1', owner_user_id: 'u-test-1', name: 'Hall', token_hash: 'bs-1-hash' })
      await setBigScreenMode(db, 'bs-1', 'manual')
      expect(await claimBigScreenToken(db, 'bs-1', 'bs-hash')).toBe(true)
      expect((await getBoardByBigScreenTokenHash(db, 'bs-hash'))?.id).toBe('bs-1')
      await clearBigScreenToken(db, 'bs-1')
      expect(await getBoardByBigScreenTokenHash(db, 'bs-hash')).toBeUndefined()
      await expect(setBigScreenMode(db, 'bs-1', 'sometimes' as never)).rejects.toThrow()
      await deleteBoard(db, 'bs-1')
    })

    it('stores a token only while the mode is not off, and a rollback keeps a newer token', async () => {
      await insertBoard(db, { id: 'bs-2', owner_user_id: 'u-test-1', name: 'Hall', token_hash: 'bs-2-hash' })
      // off (the default): a Start that overlapped the mode-off finds it off at write time
      expect(await claimBigScreenToken(db, 'bs-2', 'old')).toBe(false)
      expect(await getBoardByBigScreenTokenHash(db, 'old')).toBeUndefined()
      await setBigScreenMode(db, 'bs-2', 'auto')
      expect(await claimBigScreenToken(db, 'bs-2', 'old')).toBe(true)
      expect(await claimBigScreenToken(db, 'bs-2', 'new')).toBe(true)
      await clearBigScreenToken(db, 'bs-2', 'old') // the first Start's rollback
      expect((await getBoardByBigScreenTokenHash(db, 'new'))?.id).toBe('bs-2')
      await clearBigScreenToken(db, 'bs-2', 'new')
      expect(await getBoardByBigScreenTokenHash(db, 'new')).toBeUndefined()
      await deleteBoard(db, 'bs-2')
    })
  })

  it('starts a board on the stable bridge channel and refuses an unknown one', async () => {
    await insertBoard(db, { id: 'ch-1', owner_user_id: 'u-test-1', name: 'Hall', token_hash: 'ch-1-hash' })
    expect((await getBoardById(db, 'ch-1'))?.bridge_channel).toBe('stable')
    await setBridgeChannel(db, 'ch-1', 'early')
    expect((await getBoardById(db, 'ch-1'))?.bridge_channel).toBe('early')
    await expect(setBridgeChannel(db, 'ch-1', 'nightly' as never)).rejects.toThrow()
    await deleteBoard(db, 'ch-1')
  })
})
