import { sql, type Kysely } from 'kysely'
import type { Handicap } from '../shared/handicap.js'
import { z } from 'zod'
import type { Database } from './schema.js'
import { toAvatar } from './users.js'
import {
  ACTIVITY_KINDS,
  type ActivityData,
  type ActivityKind,
  type InviteRow,
  type LobbyAccess,
  type LobbyPerson,
  type LobbyState,
  type NextGame,
  type TeamId,
  type ThrowOrder,
} from '../lobby/types.js'
import type { BotConfig, Seat } from '../session/types.js'
import type { BotSpeed } from '../shared/botLevels.js'

/** How many activity lines a lobby shows (newest first). */
export const ACTIVITY_LIMIT = 50

export type NewLobby = { id: string; name: string; hostUserId: string; code: string }
export type NewPerson = {
  id: string
  lobbyId: string
  userId: string | null
  addedByUserId: string
  name: string
  boardId: string | null
  ready: boolean
  joinedAt?: Date
  /** A bot's difficulty 1-20 and speed; omit or null for a member/guest. */
  bot?: BotConfig | null
}
export type LobbyUpdate = {
  name?: string
  host_user_id?: string | null
  code?: string
  throw_order?: ThrowOrder
  access?: LobbyAccess
  next_game?: NextGame | null
}
export type PersonUpdate = {
  board_id?: string | null
  board_moved_by?: string | null
  plays?: boolean
  ready?: boolean
  team?: TeamId | null
  handicap?: Handicap | null
  name?: string
  bot_level?: number
  bot_speed?: BotSpeed
}

// JSON columns are read defensively: a value that doesn't parse reads as absent
const ConfigSchema = z.record(z.string(), z.unknown())
const NextGameSchema = z.object({ gameId: z.string(), config: ConfigSchema })
const ThrowOrderSchema = z.enum(['lobby', 'random', 'bulloff'])
const InOutSchema = z.enum(['straight', 'double', 'master'])
const HandicapSchema = z.object({
  startScore: z.number().int().optional(),
  inMode: InOutSchema.optional(),
  outMode: InOutSchema.optional(),
})
const AccessSchema = z.enum(['friends', 'invite'])
const ActivityKindSchema = z.enum(ACTIVITY_KINDS)
const ActivityDataSchema = z.object({
  name: z.string().optional(),
  userId: z.string().nullable().optional(),
  fromBoardName: z.string().nullable().optional(),
  toBoardName: z.string().nullable().optional(),
  sessionId: z.string().optional(),
  gameId: z.string().optional(),
  winnerName: z.string().nullable().optional(),
  players: z.array(z.object({ name: z.string(), placement: z.number().int(), forfeited: z.boolean() })).optional(),
  config: z.record(z.string(), z.unknown()).optional(),
})

function parsed<T>(schema: z.ZodType<T>, value: unknown): T | null {
  const r = schema.safeParse(value)
  return r.success ? r.data : null
}

const json = (v: NextGame | null): string | null => (v === null ? null : JSON.stringify(v))

/** A new lobby with its host as the first person and an "opened" line. Its own transaction. */
export async function insertLobby(db: Kysely<Database>, lobby: NewLobby, host: Omit<NewPerson, 'lobbyId'>): Promise<void> {
  await db.transaction().execute(async trx => {
    await trx.insertInto('lobbies').values({ id: lobby.id, name: lobby.name, host_user_id: lobby.hostUserId, code: lobby.code }).execute()
    await insertPerson(trx, { ...host, lobbyId: lobby.id })
    await addActivity(trx, lobby.id, 'opened', lobby.hostUserId, { name: host.name })
  })
}

/** Adds a person at the end of the lobby order. */
export async function insertPerson(db: Kysely<Database>, p: NewPerson): Promise<void> {
  await db
    .insertInto('lobby_people')
    .values({
      id: p.id,
      lobby_id: p.lobbyId,
      user_id: p.userId,
      added_by_user_id: p.addedByUserId,
      name: p.name,
      board_id: p.boardId,
      ready: p.ready,
      board_moved_by: null,
      joined_at: p.joinedAt ?? new Date(),
      bot_level: p.bot?.level ?? null,
      bot_speed: p.bot?.speed ?? null,
      position: sql<number>`(SELECT COALESCE(MAX(position) + 1, 0) FROM lobby_people WHERE lobby_id = ${p.lobbyId})`,
    })
    .execute()
}

export async function getOpenLobbyIdOfUser(db: Kysely<Database>, userId: string): Promise<string | undefined> {
  const row = await db.selectFrom('lobby_people').select('lobby_id').where('user_id', '=', userId).executeTakeFirst()
  return row?.lobby_id
}

/** The accounts among a lobby's people. */
export async function lobbyUserIds(db: Kysely<Database>, lobbyId: string): Promise<string[]> {
  const rows = await db
    .selectFrom('lobby_people')
    .select('user_id')
    .where('lobby_id', '=', lobbyId)
    .where('user_id', 'is not', null)
    .execute()
  return rows.flatMap(r => (r.user_id === null ? [] : [r.user_id]))
}

export async function getOpenLobbyIds(db: Kysely<Database>): Promise<string[]> {
  const rows = await db.selectFrom('lobbies').select('id').where('closed_at', 'is', null).execute()
  return rows.map(r => r.id)
}

export async function getOpenLobbyIdByCode(db: Kysely<Database>, code: string): Promise<string | undefined> {
  const row = await db.selectFrom('lobbies').select('id').where('code', '=', code).where('closed_at', 'is', null).executeTakeFirst()
  return row?.id
}

/**
 * Open lobbies whose last activity — the newest feed line, else when it opened — is before
 * `soloBefore` (lobbies with at most one account; guests and bots don't count) or before
 * `sharedBefore` (lobbies with several accounts). `onlyId` narrows it to one lobby (the
 * re-check inside its queue). Whether a game runs isn't known here: the caller checks.
 */
export async function idleLobbyIds(db: Kysely<Database>, soloBefore: Date, sharedBefore: Date, onlyId?: string): Promise<string[]> {
  let query = db
    .selectFrom('lobbies as l')
    .select('l.id')
    .where('l.closed_at', 'is', null)
    .where(
      sql<boolean>`COALESCE((SELECT max(a.at) FROM lobby_activity a WHERE a.lobby_id = l.id), l.created_at) <
        CASE WHEN (SELECT count(*) FROM lobby_people p WHERE p.lobby_id = l.id AND p.user_id IS NOT NULL) <= 1
          THEN ${soloBefore}::timestamptz ELSE ${sharedBefore}::timestamptz END`,
    )
  if (onlyId !== undefined) query = query.where('l.id', '=', onlyId)
  return (await query.execute()).map(r => r.id)
}

/** When the game last had an event (a dart, a correction, a bull off step); null before its first. */
export async function lastGameEventAt(db: Kysely<Database>, sessionId: string): Promise<Date | null> {
  const row = await db
    .selectFrom('game_session_events')
    .select(sql<Date | null>`max(created_at)`.as('at'))
    .where('session_id', '=', sessionId)
    .executeTakeFirst()
  return row?.at ?? null
}

/**
 * Each user's usual board: the own board of their latest game that had one, else the
 * first board they paired. A joiner starts on it; the lobby shows it as "usually X".
 */
export async function usualBoards(db: Kysely<Database>, userIds: string[]): Promise<Map<string, { id: string; name: string }>> {
  const usual = new Map<string, { id: string; name: string }>()
  if (userIds.length === 0) return usual
  const recent = await db
    .selectFrom('game_players as gp')
    .innerJoin('game_sessions as gs', 'gs.id', 'gp.session_id')
    .innerJoin('boards as b', 'b.id', 'gp.board_db_id')
    .select(['gp.controller_user_id as user_id', 'b.id', 'b.name'])
    .where('gp.controller_user_id', 'in', userIds)
    .whereRef('b.owner_user_id', '=', 'gp.controller_user_id')
    .distinctOn('gp.controller_user_id')
    .orderBy('gp.controller_user_id')
    .orderBy('gs.created_at', 'desc')
    .execute()
  for (const r of recent) if (r.user_id !== null) usual.set(r.user_id, { id: r.id, name: r.name })
  const owned = await db
    .selectFrom('boards')
    .select(['owner_user_id', 'id', 'name'])
    .where('owner_user_id', 'in', userIds)
    .orderBy('created_at')
    .orderBy('id')
    .execute()
  for (const b of owned) if (!usual.has(b.owner_user_id)) usual.set(b.owner_user_id, { id: b.id, name: b.name })
  return usual
}

/**
 * Seats for players who each play from their own board, as a queued game starts them: their open
 * lobby seat's board, else their usual one; entered by hand without one, or when it is `busy` or
 * taken by an earlier seat.
 */
export async function ownBoardSeats(
  db: Kysely<Database>,
  players: readonly { userId: string; name: string }[],
  busy: (boardId: string) => boolean,
): Promise<Seat[]> {
  const usual = await usualBoards(
    db,
    players.map(p => p.userId),
  )
  const seats: Seat[] = []
  for (const p of players) {
    const lobbyId = await getOpenLobbyIdOfUser(db, p.userId)
    const person = lobbyId === undefined ? undefined : (await loadLobby(db, lobbyId))?.people.find(x => x.userId === p.userId)
    const board =
      person === undefined
        ? (usual.get(p.userId) ?? null)
        : person.boardId === null
          ? null
          : { id: person.boardId, name: person.boardName ?? '' }
    const free = board !== null && !busy(board.id) && !seats.some(s => s.boardId === board.id)
    seats.push({
      name: p.name,
      userId: p.userId,
      controllerUserId: p.userId,
      boardId: free ? board.id : null,
      boardName: free ? board.name : null,
      bot: null,
    })
  }
  return seats
}

/** The lobby with its people (board names, owners, usual boards), pending invites and feed. */
export async function loadLobby(db: Kysely<Database>, id: string): Promise<LobbyState | undefined> {
  const row = await db.selectFrom('lobbies').selectAll().where('id', '=', id).executeTakeFirst()
  if (!row) return undefined
  const people = await db
    .selectFrom('lobby_people as p')
    .leftJoin('boards as b', 'b.id', 'p.board_id')
    .leftJoin('user as u', 'u.id', 'p.user_id')
    .select([
      'p.id',
      'p.user_id',
      'p.added_by_user_id',
      'p.name',
      'p.board_id',
      'b.name as board_name',
      'b.owner_user_id as board_owner_user_id',
      'p.position',
      'p.plays',
      'p.ready',
      'p.board_moved_by',
      'p.joined_at',
      'p.team',
      'p.bot_level',
      'p.bot_speed',
      'p.handicap',
      'u.avatar_kind',
      'u.avatar_preset',
      'u.avatar_background',
      'u.avatar_version',
    ])
    .where('p.lobby_id', '=', id)
    .orderBy('p.position')
    .orderBy('p.joined_at')
    .execute()
  const usual = await usualBoards(
    db,
    people.flatMap(p => (p.user_id === null ? [] : [p.user_id])),
  )
  const invites = await db
    .selectFrom('lobby_invites as i')
    .innerJoin('user as u', 'u.id', 'i.invitee_user_id')
    .select([
      'i.id',
      'i.invitee_user_id',
      'u.name',
      'u.avatar_kind',
      'u.avatar_preset',
      'u.avatar_background',
      'u.avatar_version',
      'i.inviter_user_id',
      'i.created_at',
    ])
    .where('i.lobby_id', '=', id)
    .where('i.status', '=', 'pending')
    .orderBy('i.created_at')
    .execute()
  const activity = await db
    .selectFrom('lobby_activity as a')
    .leftJoin('user as u', 'u.id', 'a.actor_user_id')
    .select(['a.id', 'a.at', 'a.kind', 'a.actor_user_id', 'u.name as actor_name', 'a.data'])
    .where('a.lobby_id', '=', id)
    .orderBy('a.id', 'desc')
    .limit(ACTIVITY_LIMIT)
    .execute()
  return {
    id: row.id,
    name: row.name,
    hostUserId: row.host_user_id,
    code: row.code,
    throwOrder: parsed(ThrowOrderSchema, row.throw_order) ?? 'lobby',
    access: parsed(AccessSchema, row.access) ?? 'friends',
    nextGame: parsed(NextGameSchema, row.next_game),
    createdAt: row.created_at,
    closedAt: row.closed_at,
    people: people.map(p => ({
      id: p.id,
      userId: p.user_id,
      addedByUserId: p.added_by_user_id,
      name: p.name,
      boardId: p.board_id,
      boardName: p.board_name,
      boardOwnerUserId: p.board_owner_user_id,
      position: p.position,
      plays: p.plays,
      ready: p.ready,
      boardMovedBy: p.board_moved_by,
      joinedAt: p.joined_at,
      usualBoardName: p.user_id === null ? null : (usual.get(p.user_id)?.name ?? null),
      team: p.team,
      bot: p.bot_level === null || p.bot_speed === null ? null : { level: p.bot_level, speed: p.bot_speed },
      handicap: parsed(HandicapSchema, p.handicap),
      // Guests and bots have no account row to join, so no avatar to show either.
      avatar: toAvatar(p),
    })),
    invites: invites.map(i => ({
      id: i.id,
      userId: i.invitee_user_id,
      name: i.name,
      avatar: toAvatar(i),
      invitedByUserId: i.inviter_user_id,
      createdAt: i.created_at,
    })),
    activity: activity.flatMap(a => {
      // A kind this build doesn't know (written by a newer one) is left out
      const kind = parsed(ActivityKindSchema, a.kind)
      if (kind === null) return []
      return [
        { id: a.id, at: a.at, kind, actorUserId: a.actor_user_id, actorName: a.actor_name, data: parsed(ActivityDataSchema, a.data) ?? {} },
      ]
    }),
  }
}

export async function updateLobby(db: Kysely<Database>, id: string, u: LobbyUpdate): Promise<void> {
  const { next_game, ...plain } = u
  await db
    .updateTable('lobbies')
    .set({
      ...plain,
      ...(next_game === undefined ? {} : { next_game: json(next_game) }),
    })
    .where('id', '=', id)
    .execute()
}

export async function updatePerson(db: Kysely<Database>, id: string, u: PersonUpdate): Promise<void> {
  await db.updateTable('lobby_people').set(u).where('id', '=', id).execute()
}

/** Who's on which team, in lobby order: what assigning teams needs. */
export async function teamRoster(db: Kysely<Database>, lobbyId: string): Promise<Pick<LobbyPerson, 'id' | 'plays' | 'team'>[]> {
  return db
    .selectFrom('lobby_people')
    .select(['id', 'plays', 'team'])
    .where('lobby_id', '=', lobbyId)
    .orderBy('position')
    .orderBy('joined_at')
    .execute()
}

/** Puts people on teams (person id → team). */
export async function setTeams(db: Kysely<Database>, teams: ReadonlyMap<string, TeamId>): Promise<void> {
  const both: TeamId[] = ['A', 'B']
  for (const team of both) {
    const ids = [...teams].flatMap(([id, t]) => (t === team ? [id] : []))
    if (ids.length > 0) await db.updateTable('lobby_people').set({ team }).where('id', 'in', ids).execute()
  }
}

/** Rewrites the lobby order: `ids` first to last. */
export async function setPositions(db: Kysely<Database>, lobbyId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return
  // one statement, so a reorder lands whole or not at all
  await db
    .updateTable('lobby_people')
    .set({ position: sql<number>`array_position(${ids}::text[], id) - 1` })
    .where('lobby_id', '=', lobbyId)
    .where('id', 'in', ids)
    .execute()
}

/** Exactly these people play the game that starts (kept in played_last for a rematch); the others sit it out. */
export async function setPlaying(db: Kysely<Database>, lobbyId: string, personIds: string[]): Promise<void> {
  const playing = sql<boolean>`id = ANY(${personIds})`
  await db.updateTable('lobby_people').set({ plays: playing, played_last: playing }).where('lobby_id', '=', lobbyId).execute()
}

/** Rematch: whoever played the last game plays, everyone else sits out. Nothing if nobody from it is left. */
export async function restoreLastLineUp(db: Kysely<Database>, lobbyId: string): Promise<void> {
  await db
    .updateTable('lobby_people')
    .set(eb => ({ plays: eb.ref('played_last') }))
    .where('lobby_id', '=', lobbyId)
    .where(eb =>
      eb.exists(eb.selectFrom('lobby_people as l').select('l.id').where('l.lobby_id', '=', lobbyId).where('l.played_last', '=', true)),
    )
    .execute()
}

export async function deletePeople(db: Kysely<Database>, ids: string[]): Promise<void> {
  if (ids.length === 0) return
  await db.deleteFrom('lobby_people').where('id', 'in', ids).execute()
}

/** People in the lobby on one of the owner's boards go to Manual: the boards left with their owner. */
export async function clearBoardsOf(db: Kysely<Database>, lobbyId: string, ownerUserId: string): Promise<void> {
  await db
    .updateTable('lobby_people')
    .set({ board_id: null, board_moved_by: null })
    .where('lobby_id', '=', lobbyId)
    .where('board_id', 'in', db.selectFrom('boards').select('id').where('owner_user_id', '=', ownerUserId))
    .execute()
}

/** Whether someone sits at the board in an open lobby. */
export async function boardInOpenLobby(db: Kysely<Database>, boardId: string): Promise<boolean> {
  const row = await db
    .selectFrom('lobby_people as p')
    .innerJoin('lobbies as l', 'l.id', 'p.lobby_id')
    .select('p.id')
    .where('p.board_id', '=', boardId)
    .where('l.closed_at', 'is', null)
    .executeTakeFirst()
  return row !== undefined
}

/** Whether the user sits at the board in an open lobby. */
export async function seatedInOpenLobby(db: Kysely<Database>, boardId: string, userId: string): Promise<boolean> {
  const row = await db
    .selectFrom('lobby_people as p')
    .innerJoin('lobbies as l', 'l.id', 'p.lobby_id')
    .select('p.id')
    .where('p.board_id', '=', boardId)
    .where('p.user_id', '=', userId)
    .where('l.closed_at', 'is', null)
    .executeTakeFirst()
  return row !== undefined
}

/** A board is going away: everyone on it in any lobby goes to Manual. Returns the lobbies changed. */
export async function releaseBoard(db: Kysely<Database>, boardId: string): Promise<string[]> {
  const rows = await db
    .updateTable('lobby_people')
    .set({ board_id: null, board_moved_by: null })
    .where('board_id', '=', boardId)
    .returning('lobby_id')
    .execute()
  return [...new Set(rows.map(r => r.lobby_id))]
}

/** The account was renamed: its row in its open lobby follows. */
export async function renameMember(db: Kysely<Database>, userId: string, name: string): Promise<void> {
  await db.updateTable('lobby_people').set({ name }).where('user_id', '=', userId).execute()
}

/** After every game: everyone is back in and no member is ready (a guest's ready follows its adder's: effectiveReady). */
export async function resetAfterGame(db: Kysely<Database>, lobbyId: string): Promise<void> {
  await db
    .updateTable('lobby_people')
    .set({ plays: true, ready: sql<boolean>`user_id IS NULL` })
    .where('lobby_id', '=', lobbyId)
    .execute()
}

export async function addActivity(
  db: Kysely<Database>,
  lobbyId: string,
  kind: ActivityKind,
  actorUserId: string | null,
  data: ActivityData,
): Promise<void> {
  await db
    .insertInto('lobby_activity')
    .values({ lobby_id: lobbyId, kind, actor_user_id: actorUserId, data: JSON.stringify(data) })
    .execute()
}

/**
 * Locks the lobby row (FOR SHARE) and reports whether it's still open. Call this inside
 * the same transaction as a write that must never land after the lobby closes (an insert
 * into `lobby_people`, say): the row lock makes it wait out a concurrent `closeLobbyRows`
 * (whose closing UPDATE takes a conflicting lock on the same row — see there), so the two
 * can never leave a person row pointing at a lobby that's already closed. A backstop for
 * the app-level checks, not a replacement for them.
 */
export async function lobbyIsOpenForShare(db: Kysely<Database>, lobbyId: string): Promise<boolean> {
  const row = await db.selectFrom('lobbies').select('closed_at').where('id', '=', lobbyId).forShare().executeTakeFirst()
  return row !== undefined && row.closed_at === null
}

/**
 * Closes the lobby: its people and feed go, pending invites expire. Returns who had one,
 * or null if it was closed already (by a concurrent call — nothing left to do). Its own
 * transaction. The closing UPDATE runs first, guarded by `closed_at IS NULL`: that's the
 * statement that conflicts with `lobbyIsOpenForShare`'s row lock (see there).
 */
export async function closeLobbyRows(db: Kysely<Database>, lobbyId: string, at: Date): Promise<string[] | null> {
  return db.transaction().execute(async trx => {
    const closed = await trx
      .updateTable('lobbies')
      .set({ closed_at: at })
      .where('id', '=', lobbyId)
      .where('closed_at', 'is', null)
      .returning('id')
      .executeTakeFirst()
    if (!closed) return null
    await trx.deleteFrom('lobby_people').where('lobby_id', '=', lobbyId).execute()
    await trx.deleteFrom('lobby_activity').where('lobby_id', '=', lobbyId).execute()
    const expired = await trx
      .updateTable('lobby_invites')
      .set({ status: 'expired' })
      .where('lobby_id', '=', lobbyId)
      .where('status', '=', 'pending')
      .returning('invitee_user_id')
      .execute()
    return expired.map(r => r.invitee_user_id)
  })
}

export async function insertInvite(
  db: Kysely<Database>,
  i: { id: string; lobbyId: string; inviteeUserId: string; inviterUserId: string },
): Promise<void> {
  await db
    .insertInto('lobby_invites')
    .values({ id: i.id, lobby_id: i.lobbyId, invitee_user_id: i.inviteeUserId, inviter_user_id: i.inviterUserId })
    .execute()
}

export async function getInvite(db: Kysely<Database>, id: string) {
  return db.selectFrom('lobby_invites').selectAll().where('id', '=', id).executeTakeFirst()
}

export async function setInviteStatus(db: Kysely<Database>, id: string, status: 'accepted' | 'declined'): Promise<void> {
  await db.updateTable('lobby_invites').set({ status }).where('id', '=', id).where('status', '=', 'pending').execute()
}

/** The user joined: their pending invites to this lobby are accepted. */
export async function acceptInvites(db: Kysely<Database>, lobbyId: string, userId: string): Promise<void> {
  await db
    .updateTable('lobby_invites')
    .set({ status: 'accepted' })
    .where('lobby_id', '=', lobbyId)
    .where('invitee_user_id', '=', userId)
    .where('status', '=', 'pending')
    .execute()
}

/** The user's pending invites to open lobbies, newest first. */
export async function pendingInvitesFor(db: Kysely<Database>, userId: string): Promise<InviteRow[]> {
  const rows = await db
    .selectFrom('lobby_invites as i')
    .innerJoin('lobbies as l', 'l.id', 'i.lobby_id')
    .leftJoin('user as u', 'u.id', 'i.inviter_user_id')
    .select([
      'i.id',
      'i.lobby_id',
      'l.name as lobby_name',
      'i.inviter_user_id',
      'u.name as inviter_name',
      'u.avatar_kind',
      'u.avatar_preset',
      'u.avatar_background',
      'u.avatar_version',
      'i.created_at',
    ])
    .where('i.invitee_user_id', '=', userId)
    .where('i.status', '=', 'pending')
    .where('l.closed_at', 'is', null)
    .orderBy('i.created_at', 'desc')
    .execute()
  return rows.map(r => ({
    id: r.id,
    lobbyId: r.lobby_id,
    lobbyName: r.lobby_name,
    // The inviter's account may be gone (the left join finds no row)
    inviter:
      r.inviter_user_id === null || r.inviter_name === null
        ? null
        : { userId: r.inviter_user_id, name: r.inviter_name, guest: false, avatar: toAvatar(r) },
    createdAt: r.created_at,
  }))
}
