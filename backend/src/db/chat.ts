// Chat's queries (migrations 086, 090). Who may read and send is decided by chat/service.ts.
import { sql, type Kysely, type Selectable } from 'kysely'
import type { ChatConversationsTable, Database } from './schema.js'
import type { components } from '../schema/api.js'
import { CHAT_RULES } from '../shared/chat.js'
import { friendIdsOf } from './friends.js'
import { toAvatar } from './users.js'

export type ChatMessage = components['schemas']['ChatMessage']
type UserRef = components['schemas']['UserRef']
export type ChatRow = Selectable<ChatConversationsTable>
export type ChatKey =
  | { kind: 'dm'; userA: string; userB: string }
  | { kind: 'lobby'; lobbyId: string }
  | { kind: 'game'; sessionId: string }

type MessageRecord = {
  id: string
  conversation_id: string
  sender_id: string | null
  kind: ChatMessage['kind']
  body: string
  data: Record<string, unknown> | null
  client_id: string | null
  created_at: Date
  deleted_at: Date | null
  name: string | null
  avatar_kind: 'none' | 'preset' | 'upload' | null
  avatar_preset: string | null
  avatar_background: string | null
  avatar_version: number | null
  /** share: whether its game is still there, and whether a moderator invalidated it. */
  shared_game: string | null
  shared_invalidated_at: Date | null
}

/** A shared game now: still there, invalidated since, or deleted. */
const shareStatus = (r: MessageRecord) => (r.shared_game === null ? 'gone' : r.shared_invalidated_at === null ? 'ok' : 'invalidated')

/** A stored line as the API shows it; the client id only to its sender. */
export function toMessage(r: MessageRecord, viewerId: string | null): ChatMessage {
  const removed = r.deleted_at !== null
  return {
    id: r.id,
    chatId: r.conversation_id,
    ...(r.sender_id !== null && { sender: { id: r.sender_id, name: r.name ?? '', avatar: toAvatar(r) } }),
    kind: r.kind,
    body: removed ? '' : r.body,
    ...(r.data !== null && !removed && { data: r.kind === 'share' ? { ...r.data, status: shareStatus(r) } : r.data }),
    ...(r.client_id !== null && r.sender_id === viewerId && { clientId: r.client_id }),
    createdAt: r.created_at.toISOString(),
    removed,
  }
}

const messages = (db: Kysely<Database>) =>
  db
    .selectFrom('chat_messages as m')
    .leftJoin('user as u', 'u.id', 'm.sender_id')
    .leftJoin('game_sessions as sg', join => join.on('m.kind', '=', 'share').on(sql<boolean>`sg.id = m.data->>'gameId'`))
    .select([
      'sg.id as shared_game',
      'sg.invalidated_at as shared_invalidated_at',
      'm.id',
      'm.conversation_id',
      'm.sender_id',
      'm.kind',
      'm.body',
      'm.data',
      'm.client_id',
      'm.created_at',
      'm.deleted_at',
      'u.name',
      'u.avatar_kind',
      'u.avatar_preset',
      'u.avatar_background',
      'u.avatar_version',
    ])

export async function getChat(db: Kysely<Database>, id: string): Promise<ChatRow | undefined> {
  return db.selectFrom('chat_conversations').selectAll().where('id', '=', id).executeTakeFirst()
}

/** The chat for `key`, made with `id` the first time (two callers at once get the same one). */
export async function ensureChat(db: Kysely<Database>, id: string, key: ChatKey): Promise<ChatRow> {
  const values =
    key.kind === 'dm'
      ? { user_a: key.userA, user_b: key.userB }
      : key.kind === 'lobby'
        ? { lobby_id: key.lobbyId }
        : { game_session_id: key.sessionId }
  await db
    .insertInto('chat_conversations')
    .values({ id, kind: key.kind, ...values })
    .onConflict(oc => oc.doNothing())
    .execute()
  const chat = await findChat(db, key)
  if (!chat) throw new Error('chat vanished right after it was made')
  return chat
}

export async function findChat(db: Kysely<Database>, key: ChatKey): Promise<ChatRow | undefined> {
  let q = db.selectFrom('chat_conversations').selectAll()
  if (key.kind === 'dm') q = q.where('user_a', '=', key.userA).where('user_b', '=', key.userB)
  else if (key.kind === 'lobby') q = q.where('lobby_id', '=', key.lobbyId)
  else q = q.where('game_session_id', '=', key.sessionId)
  return q.executeTakeFirst()
}

export type NewMessage = {
  chatId: string
  senderId: string | null
  kind: ChatMessage['kind']
  body?: string
  data?: Record<string, unknown>
  clientId?: string
}

/** Stores a line; a sender's second send with the same client id returns the first one instead. */
export async function insertMessage(db: Kysely<Database>, m: NewMessage): Promise<{ message: MessageRecord; created: boolean }> {
  const row = await db
    .insertInto('chat_messages')
    .values({
      conversation_id: m.chatId,
      sender_id: m.senderId,
      kind: m.kind,
      body: m.body ?? '',
      data: m.data === undefined ? null : JSON.stringify(m.data),
      client_id: m.clientId ?? null,
    })
    .onConflict(oc => oc.columns(['sender_id', 'client_id']).where('client_id', 'is not', null).doNothing())
    .returning('id')
    .executeTakeFirst()
  // No row: a retry raced its first send, which made the line
  const found = await messages(db)
    .where(
      row ? eb => eb('m.id', '=', row.id) : eb => eb.and([eb('m.sender_id', '=', m.senderId), eb('m.client_id', '=', m.clientId ?? null)]),
    )
    .executeTakeFirstOrThrow()
  return { message: found, created: row !== undefined }
}

/** The line the sender already made with this client id (a retried send). */
export async function messageByClient(db: Kysely<Database>, senderId: string, clientId: string): Promise<MessageRecord | undefined> {
  return messages(db).where('m.sender_id', '=', senderId).where('m.client_id', '=', clientId).executeTakeFirst()
}

export async function getMessage(db: Kysely<Database>, id: string): Promise<MessageRecord | undefined> {
  return messages(db).where('m.id', '=', id).executeTakeFirst()
}

/** Up to `limit` lines before `before` (or the newest), oldest first, without those of people the viewer blocked. */
export async function messagePage(
  db: Kysely<Database>,
  chatId: string,
  viewerId: string,
  before: string | null,
  limit: number,
): Promise<{ messages: ChatMessage[]; more: boolean }> {
  let q = messages(db)
    .where('m.conversation_id', '=', chatId)
    .where(eb =>
      eb.or([
        eb('m.sender_id', 'is', null),
        eb.not(
          eb.exists(
            eb
              .selectFrom('chat_blocks as b')
              .select('b.user_id')
              .where('b.user_id', '=', viewerId)
              .whereRef('b.blocked_user_id', '=', 'm.sender_id'),
          ),
        ),
      ]),
    )
  if (before !== null) q = q.where('m.id', '<', before)
  const rows = await q
    .orderBy('m.id', 'desc')
    .limit(limit + 1)
    .execute()
  return {
    messages: rows
      .slice(0, limit)
      .reverse()
      .map(r => toMessage(r, viewerId)),
    more: rows.length > limit,
  }
}

/** Moves the user's read marker forward to `messageId` (never back). */
export async function markRead(db: Kysely<Database>, chatId: string, userId: string, messageId: string): Promise<void> {
  await db
    .insertInto('chat_reads')
    .values({ conversation_id: chatId, user_id: userId, last_read_id: messageId })
    .onConflict(oc =>
      oc
        .columns(['conversation_id', 'user_id'])
        .doUpdateSet({ last_read_id: sql`GREATEST(chat_reads.last_read_id, excluded.last_read_id)` }),
    )
    .execute()
}

export async function setMuted(db: Kysely<Database>, chatId: string, userId: string, muted: boolean): Promise<void> {
  await db
    .insertInto('chat_reads')
    .values({ conversation_id: chatId, user_id: userId, muted })
    .onConflict(oc => oc.columns(['conversation_id', 'user_id']).doUpdateSet({ muted }))
    .execute()
}

type SummaryRow = {
  id: string
  kind: ChatRow['kind']
  name: string | null
  lobby_id: string | null
  game_session_id: string | null
  peer_id: string | null
  peer_name: string | null
  avatar_kind: 'none' | 'preset' | 'upload' | null
  avatar_preset: string | null
  avatar_background: string | null
  avatar_version: number | null
  muted: boolean | null
  peer_read_id: string | null
  unread: number
  last_id: string | null
}

/** A chat as the API shows it, before the service adds its title and whether the user may send; `name` is a group's. */
export type ChatSummaryRow = Omit<components['schemas']['ChatSummary'], 'title' | 'canSend'> & { name: string | null }

/**
 * The user's DMs with at least one line they can see, their groups, plus the chats in `dmsAnd` (their lobby's), or
 * just the one chat `only`, newest line first. Unread: lines after their read marker, not theirs, not removed,
 * not from someone they blocked.
 */
export async function chatSummaries(
  db: Kysely<Database>,
  userId: string,
  scope: { dmsAnd: string[] } | { only: string },
): Promise<ChatSummaryRow[]> {
  const visible = sql`(m.sender_id IS NULL OR NOT EXISTS (SELECT 1 FROM chat_blocks b WHERE b.user_id = ${userId} AND b.blocked_user_id = m.sender_id))`
  const which =
    'only' in scope
      ? sql`c.id = ${scope.only}`
      : sql`(c.kind = 'dm' AND (c.user_a = ${userId} OR c.user_b = ${userId}))
          OR (c.kind = 'group' AND EXISTS (SELECT 1 FROM chat_members cm WHERE cm.conversation_id = c.id AND cm.user_id = ${userId}))${scope.dmsAnd.length > 0 ? sql` OR c.id IN (${sql.join(scope.dmsAnd)})` : sql``}`
  const { rows } = await sql<SummaryRow>`
    SELECT c.id, c.kind, c.name, c.lobby_id, c.game_session_id,
      p.id AS peer_id, p.name AS peer_name, p.avatar_kind, p.avatar_preset, p.avatar_background, p.avatar_version,
      r.muted, pr.last_read_id AS peer_read_id,
      (SELECT count(*)::int FROM chat_messages m
        WHERE m.conversation_id = c.id AND m.id > COALESCE(r.last_read_id, 0) AND m.deleted_at IS NULL
          AND m.sender_id IS DISTINCT FROM ${userId} AND ${visible}) AS unread,
      (SELECT max(m.id) FROM chat_messages m WHERE m.conversation_id = c.id AND ${visible}) AS last_id
    FROM chat_conversations c
    LEFT JOIN "user" p ON c.kind = 'dm' AND p.id = CASE WHEN c.user_a = ${userId} THEN c.user_b ELSE c.user_a END
    LEFT JOIN chat_reads r ON r.conversation_id = c.id AND r.user_id = ${userId}
    LEFT JOIN chat_reads pr ON c.kind = 'dm' AND pr.conversation_id = c.id AND pr.user_id = p.id
    WHERE ${which}
  `.execute(db)
  const lastIds = rows.flatMap(r => (r.last_id === null ? [] : [r.last_id]))
  const lasts = new Map(
    lastIds.length === 0 ? [] : (await messages(db).where('m.id', 'in', lastIds).execute()).map(m => [m.id, toMessage(m, userId)]),
  )
  const members = await membersOf(
    db,
    rows.flatMap(r => (r.kind === 'group' ? [r.id] : [])),
  )
  return rows
    .filter(r => 'only' in scope || r.kind !== 'dm' || r.last_id !== null)
    .map(r => ({
      id: r.id,
      kind: r.kind,
      name: r.name,
      members: r.kind === 'group' ? (members.get(r.id) ?? []) : null,
      lobbyId: r.lobby_id,
      gameId: r.game_session_id,
      peer: r.peer_id === null ? null : { id: r.peer_id, name: r.peer_name ?? '', avatar: toAvatar(r) },
      muted: r.muted ?? false,
      peerReadId: r.kind === 'dm' ? (r.peer_read_id ?? '0') : null,
      unread: r.unread,
      last: r.last_id === null ? null : (lasts.get(r.last_id) ?? null),
    }))
    .sort((a, b) => Number(b.last?.id ?? 0) - Number(a.last?.id ?? 0))
}

// Groups

/** Makes a group with its creator and the people they picked. */
export async function createGroup(
  db: Kysely<Database>,
  g: { id: string; name: string; creatorId: string; userIds: string[] },
): Promise<ChatRow> {
  return db.transaction().execute(async trx => {
    const chat = await trx
      .insertInto('chat_conversations')
      .values({ id: g.id, kind: 'group', name: g.name, created_by: g.creatorId })
      .returningAll()
      .executeTakeFirstOrThrow()
    await trx
      .insertInto('chat_members')
      .values(
        [g.creatorId, ...g.userIds].map(u => ({ conversation_id: g.id, user_id: u, added_by: u === g.creatorId ? null : g.creatorId })),
      )
      .execute()
    return chat
  })
}

/** Each group's members as user refs, in the order they joined. */
export async function membersOf(db: Kysely<Database>, chatIds: string[]): Promise<Map<string, UserRef[]>> {
  const out = new Map<string, UserRef[]>()
  if (chatIds.length === 0) return out
  const rows = await db
    .selectFrom('chat_members as cm')
    .innerJoin('user as u', 'u.id', 'cm.user_id')
    .select(['cm.conversation_id', 'u.id', 'u.name', 'u.avatar_kind', 'u.avatar_preset', 'u.avatar_background', 'u.avatar_version'])
    .where('cm.conversation_id', 'in', chatIds)
    .orderBy('cm.created_at')
    .orderBy('u.id')
    .execute()
  for (const r of rows) out.set(r.conversation_id, [...(out.get(r.conversation_id) ?? []), { id: r.id, name: r.name, avatar: toAvatar(r) }])
  return out
}

/** A group's member ids. */
export async function memberIds(db: Kysely<Database>, chatId: string): Promise<string[]> {
  const rows = await db.selectFrom('chat_members').select('user_id').where('conversation_id', '=', chatId).execute()
  return rows.map(r => r.user_id)
}

/**
 * Adds people to a group, read up to its newest line (what came before isn't unread for them);
 * returns those who were not in it yet, or null when it would then hold more than `max`.
 */
export async function addMembers(
  db: Kysely<Database>,
  chatId: string,
  userIds: string[],
  addedBy: string,
  max: number,
): Promise<string[] | null> {
  if (userIds.length === 0) return []
  return db.transaction().execute(async trx => {
    // The group's row locked: two adds at once can't both pass the limit
    await trx.selectFrom('chat_conversations').select('id').where('id', '=', chatId).forUpdate().executeTakeFirst()
    const inIt = await trx.selectFrom('chat_members').select('user_id').where('conversation_id', '=', chatId).execute()
    const already = new Set(inIt.map(r => r.user_id))
    if (inIt.length + userIds.filter(u => !already.has(u)).length > max) return null
    const rows = await trx
      .insertInto('chat_members')
      .values(userIds.map(u => ({ conversation_id: chatId, user_id: u, added_by: addedBy })))
      .onConflict(oc => oc.doNothing())
      .returning('user_id')
      .execute()
    const added = rows.map(r => r.user_id)
    const newest = await trx
      .selectFrom('chat_messages')
      .select(eb => eb.fn.max('id').as('id'))
      .where('conversation_id', '=', chatId)
      .executeTakeFirst()
    const lastId = newest?.id
    if (added.length > 0 && lastId)
      await trx
        .insertInto('chat_reads')
        .values(added.map(u => ({ conversation_id: chatId, user_id: u, last_read_id: lastId })))
        .onConflict(oc => oc.columns(['conversation_id', 'user_id']).doUpdateSet({ last_read_id: sql`excluded.last_read_id` }))
        .execute()
    return added
  })
}

/** Takes the user out of a group with their read marker; the last one out deletes it. True when it is gone. */
export async function leaveGroup(db: Kysely<Database>, chatId: string, userId: string): Promise<boolean> {
  return db.transaction().execute(async trx => {
    await trx.deleteFrom('chat_members').where('conversation_id', '=', chatId).where('user_id', '=', userId).execute()
    await trx.deleteFrom('chat_reads').where('conversation_id', '=', chatId).where('user_id', '=', userId).execute()
    const left = await trx.selectFrom('chat_members').select('user_id').where('conversation_id', '=', chatId).executeTakeFirst()
    if (left) return false
    await trx.deleteFrom('chat_conversations').where('id', '=', chatId).execute()
    return true
  })
}

export async function renameGroup(db: Kysely<Database>, chatId: string, name: string): Promise<void> {
  await db.updateTable('chat_conversations').set({ name }).where('id', '=', chatId).where('kind', '=', 'group').execute()
}

/** Of `peerIds`, the user's friends who accept messages, with no block either way. */
export async function messageablePeers(db: Kysely<Database>, userId: string, peerIds: string[]): Promise<Set<string>> {
  const friends = new Set(await friendIdsOf(db, userId))
  const rows = await db
    .selectFrom('user as u')
    .select('u.id')
    .where('u.id', 'in', peerIds)
    .where('u.chat_messages', '=', true)
    .where(eb =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('chat_blocks as b')
            .select('b.user_id')
            .where(w =>
              w.or([
                w.and([w('b.user_id', '=', userId), w('b.blocked_user_id', '=', w.ref('u.id'))]),
                w.and([w('b.user_id', '=', w.ref('u.id')), w('b.blocked_user_id', '=', userId)]),
              ]),
            ),
        ),
      ),
    )
    .execute()
  return new Set(rows.map(r => r.id).filter(id => friends.has(id)))
}

/** Whether the user can be messaged (their own switch in Settings). */
export async function acceptsMessages(db: Kysely<Database>, userId: string): Promise<boolean> {
  const row = await db.selectFrom('user').select('chat_messages').where('id', '=', userId).executeTakeFirst()
  return row?.chat_messages ?? false
}

export async function userRef(db: Kysely<Database>, userId: string): Promise<UserRef | undefined> {
  const r = await db
    .selectFrom('user')
    .select(['id', 'name', 'avatar_kind', 'avatar_preset', 'avatar_background', 'avatar_version'])
    .where('id', '=', userId)
    .executeTakeFirst()
  return r && { id: r.id, name: r.name, avatar: toAvatar(r) }
}

// Blocks

export async function block(db: Kysely<Database>, userId: string, blockedId: string): Promise<void> {
  await db
    .insertInto('chat_blocks')
    .values({ user_id: userId, blocked_user_id: blockedId })
    .onConflict(oc => oc.doNothing())
    .execute()
}

export async function unblock(db: Kysely<Database>, userId: string, blockedId: string): Promise<void> {
  await db.deleteFrom('chat_blocks').where('user_id', '=', userId).where('blocked_user_id', '=', blockedId).execute()
}

export async function blockedUsers(db: Kysely<Database>, userId: string): Promise<UserRef[]> {
  const rows = await db
    .selectFrom('chat_blocks as b')
    .innerJoin('user as u', 'u.id', 'b.blocked_user_id')
    .select(['u.id', 'u.name', 'u.avatar_kind', 'u.avatar_preset', 'u.avatar_background', 'u.avatar_version'])
    .where('b.user_id', '=', userId)
    .orderBy('u.name')
    .execute()
  return rows.map(r => ({ id: r.id, name: r.name, avatar: toAvatar(r) }))
}

/** Whether either of the two blocked the other. */
export async function blockedEitherWay(db: Kysely<Database>, a: string, b: string): Promise<boolean> {
  const row = await db
    .selectFrom('chat_blocks')
    .select('user_id')
    .where(eb =>
      eb.or([
        eb.and([eb('user_id', '=', a), eb('blocked_user_id', '=', b)]),
        eb.and([eb('user_id', '=', b), eb('blocked_user_id', '=', a)]),
      ]),
    )
    .executeTakeFirst()
  return row !== undefined
}

/** Who of `userIds` blocked `senderId`: they get none of the sender's pushes. */
export async function blockersOf(db: Kysely<Database>, senderId: string, userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set()
  const rows = await db
    .selectFrom('chat_blocks')
    .select('user_id')
    .where('blocked_user_id', '=', senderId)
    .where('user_id', 'in', userIds)
    .execute()
  return new Set(rows.map(r => r.user_id))
}

/** Stamps `joinedAt` on the user's invite cards to the lobby that don't have one; returns them as they are now. */
export async function markInvitesJoined(db: Kysely<Database>, lobbyId: string, userId: string): Promise<MessageRecord[]> {
  const rows = await db
    .updateTable('chat_messages')
    .set({ data: sql`data || jsonb_build_object('joinedAt', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))` })
    .where('kind', '=', 'invite')
    .where(sql<boolean>`data->>'lobbyId' = ${lobbyId} AND data->>'inviteeId' = ${userId} AND NOT data ? 'joinedAt'`)
    .returning('id')
    .execute()
  return rows.length === 0
    ? []
    : messages(db)
        .where(
          'm.id',
          'in',
          rows.map(r => r.id),
        )
        .execute()
}

/** Whether the game was shared (and not removed) in a DM or group the user is in: they may then open it. */
export async function sharedWith(db: Kysely<Database>, gameId: string, userId: string): Promise<boolean> {
  const row = await db
    .selectFrom('chat_messages as m')
    .innerJoin('chat_conversations as c', 'c.id', 'm.conversation_id')
    .select('m.id')
    .where('m.kind', '=', 'share')
    .where('m.deleted_at', 'is', null)
    .where(sql<boolean>`m.data->>'gameId' = ${gameId}`)
    .where(eb =>
      eb.or([
        eb('c.user_a', '=', userId),
        eb('c.user_b', '=', userId),
        eb.exists(
          eb
            .selectFrom('chat_members as cm')
            .select('cm.user_id')
            .whereRef('cm.conversation_id', '=', 'c.id')
            .where('cm.user_id', '=', userId),
        ),
      ]),
    )
    .executeTakeFirst()
  return row !== undefined
}

// Reports and moderation

/** One report per message and reporter: a second one changes nothing. */
export async function insertReport(db: Kysely<Database>, r: { id: string; messageId: string; reporterId: string; reason: string }) {
  await db
    .insertInto('chat_reports')
    .values({ id: r.id, message_id: r.messageId, reporter_id: r.reporterId, reason: r.reason })
    .onConflict(oc => oc.doNothing())
    .execute()
}

type OpenReport = {
  id: string
  reason: string
  createdAt: Date
  reporter: UserRef
  message: MessageRecord
  chat: ChatRow
}

/** Open reports, oldest first. */
export async function openReports(db: Kysely<Database>, limit = 100): Promise<OpenReport[]> {
  const rows = await db
    .selectFrom('chat_reports as r')
    .innerJoin('user as u', 'u.id', 'r.reporter_id')
    .select(['r.id', 'r.reason', 'r.created_at', 'r.message_id', 'u.id as uid', 'u.name', 'u.avatar_kind', 'u.avatar_preset'])
    .select(['u.avatar_background', 'u.avatar_version'])
    .where('r.resolved_at', 'is', null)
    .orderBy('r.created_at')
    .limit(limit)
    .execute()
  const ids = rows.map(r => r.message_id)
  const found = ids.length === 0 ? [] : await messages(db).where('m.id', 'in', ids).execute()
  const byId = new Map(found.map(m => [m.id, m]))
  const chatIds = [...new Set(found.map(m => m.conversation_id))]
  const chats = new Map(
    (chatIds.length === 0 ? [] : await db.selectFrom('chat_conversations').selectAll().where('id', 'in', chatIds).execute()).map(c => [
      c.id,
      c,
    ]),
  )
  return rows.flatMap(r => {
    const message = byId.get(r.message_id)
    const chat = message && chats.get(message.conversation_id)
    if (!message || !chat) return []
    return [
      { id: r.id, reason: r.reason, createdAt: r.created_at, reporter: { id: r.uid, name: r.name, avatar: toAvatar(r) }, message, chat },
    ]
  })
}

/** Up to `n` lines before and after the message, it included, oldest first. */
export async function aroundMessage(db: Kysely<Database>, message: { id: string; conversation_id: string }, n: number) {
  const [before, after] = await Promise.all([
    messages(db)
      .where('m.conversation_id', '=', message.conversation_id)
      .where('m.id', '<=', message.id)
      .orderBy('m.id', 'desc')
      .limit(n + 1)
      .execute(),
    messages(db).where('m.conversation_id', '=', message.conversation_id).where('m.id', '>', message.id).orderBy('m.id').limit(n).execute(),
  ])
  return [...before.reverse(), ...after]
}

export async function dismissReport(db: Kysely<Database>, reportId: string, moderatorId: string): Promise<boolean> {
  return db.transaction().execute(async tx => {
    const res = await tx
      .updateTable('chat_reports')
      .set({ resolved_at: new Date(), resolved_by: moderatorId, resolution: 'dismissed' })
      .where('id', '=', reportId)
      .where('resolved_at', 'is', null)
      .executeTakeFirst()
    if (res.numUpdatedRows === 0n) return false
    await tx
      .insertInto('admin_audit')
      .values({ admin_user_id: moderatorId, action: 'chat.dismiss', target: reportId, detail: JSON.stringify({}) })
      .execute()
    return true
  })
}

/** Clears the message's text for everyone, closes its open reports and writes the audit row. */
export async function removeMessage(db: Kysely<Database>, messageId: string, moderatorId: string): Promise<boolean> {
  return db.transaction().execute(async tx => {
    const res = await tx
      .selectFrom('chat_messages')
      .select(['sender_id', 'body', 'conversation_id'])
      .where('id', '=', messageId)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst()
    if (!res) return false
    await tx
      .updateTable('chat_messages')
      .set({ deleted_at: new Date(), deleted_by: moderatorId, body: '' })
      .where('id', '=', messageId)
      .execute()
    await tx
      .updateTable('chat_reports')
      .set({ resolved_at: new Date(), resolved_by: moderatorId, resolution: 'removed' })
      .where('message_id', '=', messageId)
      .where('resolved_at', 'is', null)
      .execute()
    await tx
      .insertInto('admin_audit')
      .values({
        admin_user_id: moderatorId,
        action: 'chat.remove',
        target: messageId,
        detail: JSON.stringify({ chatId: res.conversation_id, senderId: res.sender_id, body: res.body }),
      })
      .execute()
    return true
  })
}

/**
 * The retention sweep: DM, group and match lines past their age, every line of a lobby closed long enough,
 * then chats left with no line (a lobby's or game's only). A line under an open report stays.
 */
export async function pruneChats(db: Kysely<Database>, now: Date): Promise<void> {
  const keep = { dmMs: CHAT_RULES.dmKeepMs, gameMs: CHAT_RULES.gameKeepMs, lobbyClosedMs: CHAT_RULES.lobbyClosedMs }
  const reported = sql<boolean>`EXISTS (SELECT 1 FROM chat_reports r WHERE r.message_id = chat_messages.id AND r.resolved_at IS NULL)`
  const ago = (ms: number) => new Date(now.getTime() - ms)
  await db
    .deleteFrom('chat_messages')
    .where(eb => eb.not(reported))
    .where(eb =>
      eb.or([
        eb.and([
          eb('created_at', '<', ago(keep.dmMs)),
          eb('conversation_id', 'in', eb.selectFrom('chat_conversations').select('id').where('kind', 'in', ['dm', 'group'])),
        ]),
        eb.and([
          eb('created_at', '<', ago(keep.gameMs)),
          eb('conversation_id', 'in', eb.selectFrom('chat_conversations').select('id').where('kind', '=', 'game')),
        ]),
        eb(
          'conversation_id',
          'in',
          eb
            .selectFrom('chat_conversations as c')
            .innerJoin('lobbies as l', 'l.id', 'c.lobby_id')
            .select('c.id')
            .where('l.closed_at', '<', ago(keep.lobbyClosedMs)),
        ),
      ]),
    )
    .execute()
  await db
    .deleteFrom('chat_conversations')
    .where('kind', '!=', 'dm')
    .where(eb =>
      eb.not(eb.exists(eb.selectFrom('chat_messages as m').select('m.id').whereRef('m.conversation_id', '=', 'chat_conversations.id'))),
    )
    .where('created_at', '<', ago(keep.lobbyClosedMs))
    // Only once its lobby is closed or its game is over: an open lobby's or a running game's empty chat stays
    .where(eb =>
      eb.or([
        eb('lobby_id', 'in', eb.selectFrom('lobbies').select('id').where('closed_at', '<', ago(keep.lobbyClosedMs))),
        eb('game_session_id', 'in', eb.selectFrom('game_sessions').select('id').where('status', '!=', 'active')),
      ]),
    )
    .execute()
}
