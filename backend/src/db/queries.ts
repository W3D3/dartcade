import { readFileSync, readdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { sql } from 'kysely'
import { log } from '../log.js'
import { ulid } from 'ulid'
import type { Kysely } from 'kysely'
import type { Database } from './schema.js'
import type { BotSpeed } from '../shared/botLevels.js'
import type { components } from '../schema/api.js'
import type { BridgeChannel } from '../shared/bridgeChannels.js'
import type { RankedGame } from '../session/types.js'
import { normalizeName } from '../shared/names.js'
import { PairingCodeClaimedError } from './errors.js'
import { groupBy } from '../util/groupBy.js'
import { newBoardToken } from '../boards/token.js'
import { insertActivity } from './activity.js'
import { finishEvents } from '../activity/events.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

export async function runMigrations(db: Kysely<Database>, opts: { until?: string; dir?: string } = {}): Promise<void> {
  // Two backends booting together would run the same migration: one at a time per schema, on
  // one connection (a session lock belongs to the connection that took it)
  await db.connection().execute(async conn => {
    await sql`SELECT pg_advisory_lock(hashtext('dartcade.migrations.' || current_schema()))`.execute(conn)
    try {
      await migrate(conn, opts)
    } finally {
      await sql`SELECT pg_advisory_unlock(hashtext('dartcade.migrations.' || current_schema()))`.execute(conn)
    }
  })
}

async function migrate(db: Kysely<Database>, opts: { until?: string; dir?: string }): Promise<void> {
  await sql
    .raw(
      `
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name    TEXT PRIMARY KEY,
      run_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `,
    )
    .execute(db)

  const migrationsDir = opts.dir ?? join(__dirname, 'migrations')
  const files = readdirSync(migrationsDir)
    .filter(f => f.endsWith('.sql'))
    .sort()

  for (const file of files) {
    const already = await sql<{ name: string }>`
      SELECT name FROM schema_migrations WHERE name = ${file}
    `.execute(db)
    if (already.rows.length > 0) {
      if (file === opts.until) break
      continue
    }

    const migrationSql = readFileSync(join(migrationsDir, file), 'utf8')
    const statements = migrationSql
      .split('\n')
      .filter(l => !l.trimStart().startsWith('--'))
      .join('\n')
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0)
    // All of a file's statements plus its schema_migrations row commit together, so a
    // failure partway through (e.g. 006's FK rewrite) leaves nothing half-applied to
    // make the next run fail on.
    const started = Date.now()
    await db.transaction().execute(async trx => {
      for (const stmt of statements) {
        await sql.raw(stmt).execute(trx)
      }
      await sql`INSERT INTO schema_migrations (name) VALUES (${file})`.execute(trx)
    })
    log.info({ migration: file, ms: Date.now() - started }, 'migration applied')
    if (file === opts.until) break
  }
}

// ---------------------------------------------------------------------------
// Game sessions and their history
// ---------------------------------------------------------------------------

export type SeatRow = {
  name: string
  user_id: string | null
  controller_user_id: string
  board_db_id: string | null
  bot_level: number | null
  bot_speed: BotSpeed | null
}
export type NewGameSession = {
  id: string
  owner_user_id: string
  board_db_id: string | null
  game_id: string
  game_version: number
  rng_seed: number
  config: unknown
  players: SeatRow[]
  /** The lobby the game is started from; absent or null for a local game. */
  lobby_id?: string | null
  /** Set for a game the ranked queue started: stored with the session, in the same transaction. */
  ranked?: RankedGame
  /** The tournament match the game is played for. */
  tournament_match_id?: string | null
}
/** A seat as read back: the controller can be gone (account deleted), the board's name comes along. */
export type StoredSeatRow = {
  name: string
  user_id: string | null
  controller_user_id: string | null
  board_db_id: string | null
  board_name: string | null
  bot_level: number | null
  bot_speed: BotSpeed | null
}
export type StoredGameSession = {
  id: string
  owner_user_id: string | null
  board_db_id: string | null
  game_id: string
  game_version: number
  rng_seed: number
  config: unknown
  created_at: Date
  players: StoredSeatRow[]
  /** The lobby of a lobby game, with its current name (null for local games). */
  lobby_id: string | null
  lobby_name: string | null
  /** Set for a game the ranked queue started. */
  ranked: RankedGame | null
  tournament_match_id: string | null
}
export type NewSessionEvent = {
  session_id: string
  seq: number
  source: 'board' | 'user' | 'system'
  kind: string
  data: unknown
  bridge_event_id: string | null
  board_db_id: string | null
  created_at: Date
}
export type StoredSessionEvent = { seq: number; source: string; kind: string; data: unknown; created_at: Date }
export type NewGameDart = {
  session_id: string
  visit: number
  dart_index: number
  seat: number
  leg: number
  phase: 'game' | 'bulloff'
  segment: unknown
  coords: { x: number; y: number } | null
  source: 'camera' | 'manual'
  corrected: boolean
  thrown_at: Date
}

/** A new running game and its seats (seat = index in `players`). */
export async function insertGameSession(db: Kysely<Database>, s: NewGameSession): Promise<void> {
  await db.transaction().execute(async trx => {
    await trx
      .insertInto('game_sessions')
      .values({
        id: s.id,
        owner_user_id: s.owner_user_id,
        board_db_id: s.board_db_id,
        game_id: s.game_id,
        game_version: s.game_version,
        rng_seed: s.rng_seed,
        config: JSON.stringify(s.config),
        status: 'active',
        lobby_id: s.lobby_id ?? null,
        tournament_match_id: s.tournament_match_id ?? null,
      })
      .execute()
    await trx
      .insertInto('game_players')
      .values(
        s.players.map((p, seat) => ({
          session_id: s.id,
          seat,
          name: p.name,
          user_id: p.user_id,
          controller_user_id: p.controller_user_id,
          board_db_id: p.board_db_id,
          bot_level: p.bot_level,
          bot_speed: p.bot_speed,
        })),
      )
      .execute()
    if (s.ranked)
      await trx
        .insertInto('ranked_matches')
        .values({
          session_id: s.id,
          mode: s.ranked.mode,
          sides: JSON.stringify(s.ranked.sides),
          entries: JSON.stringify(s.ranked.entries),
          rules: s.ranked.rules === null ? null : JSON.stringify(s.ranked.rules),
        })
        .execute()
  })
}

export async function getActiveGameSessions(db: Kysely<Database>): Promise<StoredGameSession[]> {
  const rows = await db
    .selectFrom('game_sessions as gs')
    .leftJoin('lobbies as l', 'l.id', 'gs.lobby_id')
    .leftJoin('ranked_matches as rm', 'rm.session_id', 'gs.id')
    .select([
      'gs.id',
      'gs.owner_user_id',
      'gs.board_db_id',
      'gs.game_id',
      'gs.game_version',
      'gs.rng_seed',
      'gs.config',
      'gs.created_at',
      'gs.lobby_id',
      'gs.tournament_match_id',
      'l.name as lobby_name',
      'rm.mode as ranked_mode',
      'rm.sides as ranked_sides',
      'rm.entries as ranked_entries',
      'rm.rules as ranked_rules',
    ])
    .where('gs.status', '=', 'active')
    .execute()
  if (rows.length === 0) return []
  const seats = await db
    .selectFrom('game_players as gp')
    .leftJoin('boards as b', 'b.id', 'gp.board_db_id')
    .select([
      'gp.session_id',
      'gp.name',
      'gp.user_id',
      'gp.controller_user_id',
      'gp.board_db_id',
      'b.name as board_name',
      'gp.bot_level',
      'gp.bot_speed',
    ])
    .where(
      'gp.session_id',
      'in',
      rows.map(r => r.id),
    )
    .orderBy('gp.session_id')
    .orderBy('gp.seat')
    .execute()
  const seatsBySession = groupBy(seats, s => s.session_id)
  return rows.map(({ ranked_mode, ranked_sides, ranked_entries, ranked_rules, ...r }) => ({
    ...r,
    ranked:
      ranked_mode !== null && ranked_sides !== null && ranked_entries !== null
        ? { mode: ranked_mode, sides: ranked_sides, entries: ranked_entries, rules: ranked_rules }
        : null,
    players: (seatsBySession.get(r.id) ?? []).map(s => ({
      name: s.name,
      user_id: s.user_id,
      controller_user_id: s.controller_user_id,
      board_db_id: s.board_db_id,
      board_name: s.board_name,
      bot_level: s.bot_level,
      bot_speed: s.bot_speed,
    })),
  }))
}

export async function appendSessionEvent(db: Kysely<Database>, e: NewSessionEvent): Promise<void> {
  await db
    .insertInto('game_session_events')
    .values({ ...e, data: JSON.stringify(e.data) })
    .execute()
}

/** The owners of these boards, by board id; a deleted board is left out. */
export async function getBoardOwners(db: Kysely<Database>, boardIds: string[]): Promise<Map<string, string>> {
  if (boardIds.length === 0) return new Map()
  const rows = await db.selectFrom('boards').select(['id', 'owner_user_id']).where('id', 'in', boardIds).execute()
  return new Map(rows.map(r => [r.id, r.owner_user_id]))
}

/** A game's input log in order. */
export async function getSessionEvents(db: Kysely<Database>, sessionId: string): Promise<StoredSessionEvent[]> {
  return db
    .selectFrom('game_session_events')
    .select(['seq', 'source', 'kind', 'data', 'created_at'])
    .where('session_id', '=', sessionId)
    .orderBy('seq')
    .execute()
}

// Keeps one insert well under Postgres' 65535 bind-parameter limit regardless of how
// many columns game_darts has (a very long game can commit thousands of darts at once,
// e.g. rebuild() re-inserting a whole session's history).
const DART_INSERT_CHUNK_SIZE = 1000

/** Darts of committed visits; ones already stored are skipped (a rebuild re-inserts them all). */
export async function insertGameDarts(db: Kysely<Database>, rows: NewGameDart[]): Promise<void> {
  if (rows.length === 0) return
  const values = rows.map(r => ({ ...r, segment: JSON.stringify(r.segment), coords: r.coords === null ? null : JSON.stringify(r.coords) }))
  for (let i = 0; i < values.length; i += DART_INSERT_CHUNK_SIZE) {
    await db
      .insertInto('game_darts')
      .values(values.slice(i, i + DART_INSERT_CHUNK_SIZE))
      .onConflict(oc => oc.columns(['session_id', 'visit', 'dart_index']).doNothing())
      .execute()
  }
}

/** Undo reopened a committed visit: its darts are open again, so its rows go. */
export async function deleteGameDarts(db: Kysely<Database>, sessionId: string, visit: number): Promise<void> {
  await db.deleteFrom('game_darts').where('session_id', '=', sessionId).where('visit', '=', visit).execute()
}

/** The game was won: placements, stats and forfeited status per seat (in seat order). */
export async function finishGameSession(
  db: Kysely<Database>,
  id: string,
  finishedAt: Date,
  results: { placement: number; stats: Record<string, number>; throwPosition: number; forfeited: boolean }[],
): Promise<void> {
  await db.transaction().execute(async trx => {
    await trx.updateTable('game_sessions').set({ status: 'finished', finished_at: finishedAt }).where('id', '=', id).execute()
    for (const [seat, r] of results.entries()) {
      await trx
        .updateTable('game_players')
        .set({ placement: r.placement, stats: JSON.stringify(r.stats), throw_position: r.throwPosition, forfeited: r.forfeited })
        .where('session_id', '=', id)
        .where('seat', '=', seat)
        .execute()
    }
    // What friends see on Home; a second finish (a restart rebuilding the game) writes nothing new.
    const players = await trx
      .selectFrom('game_players as p')
      .innerJoin('game_sessions as s', 's.id', 'p.session_id')
      .select(['s.game_id', 'p.seat', 'p.user_id'])
      .where('p.session_id', '=', id)
      .execute()
    const seats = results.map((r, seat) => ({ ...r, userId: players.find(p => p.seat === seat)?.user_id ?? null }))
    const mode = players[0]?.game_id
    if (mode) await insertActivity(trx, finishEvents(id, mode, seats, finishedAt))
  })
}

/** The game was ended without a result; its log and darts stay. */
export async function abortGameSession(
  db: Kysely<Database>,
  id: string,
  finishedAt: Date,
  abortedByUserId: string | null = null,
): Promise<void> {
  await db
    .updateTable('game_sessions')
    .set({ status: 'aborted', finished_at: finishedAt, aborted_by_user_id: abortedByUserId })
    .where('id', '=', id)
    .execute()
}

/** A board is busy if an active game uses it as its own board or as any seat's board. */
export async function hasActiveSessionOnBoard(db: Kysely<Database>, boardDbId: string): Promise<boolean> {
  const row = await db
    .selectFrom('game_sessions as gs')
    .leftJoin('game_players as gp', 'gp.session_id', 'gs.id')
    .select('gs.id')
    .where('gs.status', '=', 'active')
    .where(eb => eb.or([eb('gs.board_db_id', '=', boardDbId), eb('gp.board_db_id', '=', boardDbId)]))
    .executeTakeFirst()
  return row !== undefined
}

// ---------------------------------------------------------------------------
// Bridge events
// ---------------------------------------------------------------------------

export type InsertBridgeEventParams = {
  bridge_id: string
  boot_id: string
  seq: bigint
  board_id: string
  recv_wall: Date
  kind: string
  data: unknown
}

export async function insertBridgeEvent(
  db: Kysely<Database>,
  ev: InsertBridgeEventParams,
): Promise<{ inserted: boolean; id: string | null }> {
  const row = await db
    .insertInto('bridge_events')
    .values({
      bridge_id: ev.bridge_id,
      boot_id: ev.boot_id,
      seq: ev.seq,
      board_id: ev.board_id,
      recv_wall: ev.recv_wall,
      kind: ev.kind,
      data: JSON.stringify(ev.data),
    })
    .onConflict(oc => oc.columns(['bridge_id', 'boot_id', 'seq']).doNothing())
    .returning('id')
    .executeTakeFirst()
  return { inserted: row !== undefined, id: row === undefined ? null : String(row.id) }
}

// ---------------------------------------------------------------------------
// Boards
// ---------------------------------------------------------------------------

export async function getBoardsByOwner(db: Kysely<Database>, userId: string) {
  return db.selectFrom('boards').selectAll().where('owner_user_id', '=', userId).execute()
}

/** Finished games played on each board (the game's board or a seat's), by board id; boards without one are left out. */
export async function gamesOnBoards(db: Kysely<Database>, boardIds: string[]): Promise<Map<string, number>> {
  if (!boardIds.length) return new Map()
  const onBoard = db
    .selectFrom('game_players')
    .select(['session_id as id', 'board_db_id as board'])
    .where('board_db_id', 'in', boardIds)
    .union(db.selectFrom('game_sessions').select(['id', 'board_db_id as board']).where('board_db_id', 'in', boardIds))
  const rows = await db
    .selectFrom(onBoard.as('g'))
    .innerJoin('game_sessions as gs', 'gs.id', 'g.id')
    .select(['g.board', eb => eb.fn.countAll<string>().as('games')])
    .where('gs.status', '=', 'finished')
    .where('gs.invalidated_at', 'is', null)
    .groupBy('g.board')
    .execute()
  const games = new Map<string, number>()
  for (const r of rows) if (r.board) games.set(r.board, Number(r.games))
  return games
}

export async function insertBoard(
  db: Kysely<Database>,
  b: { id: string; owner_user_id: string; name: string; token_hash: string },
): Promise<void> {
  await db.insertInto('boards').values(b).execute()
}

export async function getBoardById(db: Kysely<Database>, id: string) {
  return db.selectFrom('boards').selectAll().where('id', '=', id).executeTakeFirst()
}

export async function deleteBoard(db: Kysely<Database>, id: string): Promise<void> {
  await db.deleteFrom('boards').where('id', '=', id).execute()
}

export async function renameBoard(db: Kysely<Database>, id: string, name: string): Promise<void> {
  await db.updateTable('boards').set({ name }).where('id', '=', id).execute()
}

export async function setAutoStart(db: Kysely<Database>, id: string, autoStart: boolean): Promise<void> {
  await db.updateTable('boards').set({ auto_start: autoStart }).where('id', '=', id).execute()
}

export async function setResetOnNext(db: Kysely<Database>, id: string, resetOnNext: boolean): Promise<void> {
  await db.updateTable('boards').set({ reset_on_next: resetOnNext }).where('id', '=', id).execute()
}

export async function setBridgeChannel(db: Kysely<Database>, id: string, channel: BridgeChannel): Promise<void> {
  await db.updateTable('boards').set({ bridge_channel: channel }).where('id', '=', id).execute()
}

/** Sets the mode; off also drops the token in the same UPDATE, so a live token never outlives it. */
export async function setBigScreenMode(db: Kysely<Database>, id: string, mode: components['schemas']['BigScreenMode']): Promise<void> {
  await db
    .updateTable('boards')
    .set(mode === 'off' ? { big_screen_mode: mode, big_screen_token_hash: null } : { big_screen_mode: mode })
    .where('id', '=', id)
    .execute()
}

/** The board's name and its owner's account settings in one query (a big-screen push); undefined: no such board. */
export async function getBoardWithOwnerPrefs(db: Kysely<Database>, id: string) {
  return db
    .selectFrom('boards')
    .leftJoin('user', 'user.id', 'boards.owner_user_id')
    .select(['boards.name', 'user.preferences'])
    .where('boards.id', '=', id)
    .executeTakeFirst()
}

/** Stores the big-screen token hash unless the board's mode is off (or the board is gone); false then. Decided in the UPDATE, so a mode-off in between wins. */
export async function claimBigScreenToken(db: Kysely<Database>, id: string, hash: string): Promise<boolean> {
  const r = await db
    .updateTable('boards')
    .set({ big_screen_token_hash: hash })
    .where('id', '=', id)
    .where('big_screen_mode', '<>', 'off')
    .executeTakeFirst()
  return r.numUpdatedRows > 0n
}

/** Drops the board's big-screen token; with `onlyHash`, only if that one is still the board's (a rollback must not wipe a newer token). */
export async function clearBigScreenToken(db: Kysely<Database>, id: string, onlyHash?: string): Promise<void> {
  let q = db.updateTable('boards').set({ big_screen_token_hash: null }).where('id', '=', id)
  if (onlyHash !== undefined) q = q.where('big_screen_token_hash', '=', onlyHash)
  await q.execute()
}

export async function getBoardByBigScreenTokenHash(db: Kysely<Database>, hash: string) {
  return db
    .selectFrom('boards')
    .selectAll()
    .where('big_screen_token_hash', '=', hash)
    .where('big_screen_mode', '<>', 'off')
    .executeTakeFirst()
}

export async function getBoardByTokenHash(db: Kysely<Database>, tokenHash: string) {
  return db.selectFrom('boards').selectAll().where('token_hash', '=', tokenHash).executeTakeFirst()
}

export async function insertBridgeInstallToken(
  db: Kysely<Database>,
  t: { token_hash: string; user_id: string; expires_at: Date },
): Promise<void> {
  await db.insertInto('bridge_install_tokens').values(t).execute()
}

/** Spends an install token: makes the owner's board and returns its board token, or undefined if the token is unknown, used or expired. */
export async function exchangeBridgeInstallToken(db: Kysely<Database>, tokenHash: string): Promise<string | undefined> {
  return db.transaction().execute(async trx => {
    const spent = await trx
      .deleteFrom('bridge_install_tokens')
      .where('token_hash', '=', tokenHash)
      .where('expires_at', '>', new Date())
      .returning('user_id')
      .executeTakeFirst()
    if (!spent) return undefined
    const { token, tokenHash: boardHash } = newBoardToken()
    await insertBoard(trx, { id: ulid(), owner_user_id: spent.user_id, name: 'New board', token_hash: boardHash })
    return token
  })
}

export async function updateBoardHardwareId(db: Kysely<Database>, boardDbId: string, hardwareId: string): Promise<void> {
  await db.updateTable('boards').set({ hardware_id: hardwareId }).where('id', '=', boardDbId).where('hardware_id', 'is', null).execute()
}

// ---------------------------------------------------------------------------
// Pairing codes
// ---------------------------------------------------------------------------

export async function insertPairingCode(db: Kysely<Database>, p: { code: string; expiresAt: Date }): Promise<void> {
  await db.insertInto('pairing_codes').values({ code: p.code, expires_at: p.expiresAt }).execute()
}

export async function getPairingCode(db: Kysely<Database>, code: string) {
  return db.selectFrom('pairing_codes').selectAll().where('code', '=', code).executeTakeFirst()
}

export async function claimPairingCode(db: Kysely<Database>, p: { code: string; rawToken: string; boardId: string }): Promise<void> {
  const result = await db
    .updateTable('pairing_codes')
    .set({ claimed_at: new Date(), raw_token: p.rawToken, board_id: p.boardId })
    .where('code', '=', p.code)
    .where('claimed_at', 'is', null)
    .executeTakeFirst()
  if (result.numUpdatedRows === 0n) {
    throw new PairingCodeClaimedError(p.code)
  }
}

// A bridge stops polling its code at expiry, so a code expired before `before` is dead:
// it goes, with a token nobody fetched
export async function deletePairingCodesExpiredBefore(db: Kysely<Database>, before: Date): Promise<void> {
  await db.deleteFrom('pairing_codes').where('expires_at', '<', before).execute()
}

// consumePairingToken atomically reads and clears the one-time token: it locks
// the row, returns the token if still present (nulling it), or null if it was
// already delivered. The row lock serializes concurrent polls so the token is
// handed out at most once.
export async function consumePairingToken(db: Kysely<Database>, code: string): Promise<string | null> {
  return db.transaction().execute(async trx => {
    const row = await trx.selectFrom('pairing_codes').select('raw_token').where('code', '=', code).forUpdate().executeTakeFirst()
    if (!row?.raw_token) return null
    await trx.updateTable('pairing_codes').set({ raw_token: null }).where('code', '=', code).execute()
    return row.raw_token
  })
}

// ---------------------------------------------------------------------------
// Accounts to play with
// ---------------------------------------------------------------------------

export type UserSummary = { id: string; name: string }

/** The other account with exactly this name (case-insensitive, a leading @ ignored); names are unique, so at most one. */
export async function searchUsers(db: Kysely<Database>, q: string, excludeUserId: string): Promise<UserSummary[]> {
  const name = normalizeName(q).replace(/^@/, '')
  return db
    .selectFrom('user')
    .select(['id', 'name'])
    .where('id', '!=', excludeUserId)
    .where('name_needs_change', '=', false)
    .where(sql<boolean>`lower(name) = lower(${name})`)
    .limit(1)
    .execute()
}

/** The accounts among `ids` that exist. */
export async function getUsersByIds(db: Kysely<Database>, ids: string[]): Promise<UserSummary[]> {
  if (ids.length === 0) return []
  return db.selectFrom('user').select(['id', 'name']).where('id', 'in', ids).execute()
}
