// Chat's rules (docs/superpowers/specs/2026-12-08-chat-design.md): who is in a chat, who may send,
// the limits, and the pushes. The queries are in db/chat.ts; every push goes out on /ws/me.
import type { Kysely } from 'kysely'
import { ulid } from 'ulid'
import type { Database } from '../db/schema.js'
import type { components } from '../schema/api.js'
import type { ChatNewMessage, ChatReadMessage, ChatRemovedMessage, ChatTypingMessage } from '../schema/lobby-ws.js'
import { areFriends } from '../db/friends.js'
import * as q from '../db/chat.js'
import { CHAT_RULES, cleanGroupName, cleanMessage, dmPair } from '../shared/chat.js'
import type { LobbyInviteSent } from '../lobby/service.js'
import { warn } from '../log.js'
import { sharePreview } from './share.js'

type ChatSummary = components['schemas']['ChatSummary']
type ChatPage = components['schemas']['ChatPage']
type ChatReport = components['schemas']['ChatReport']
type ConflictCode = components['schemas']['ChatConflict']['code']
type UserRef = components['schemas']['UserRef']
type ChatKind = ChatSummary['kind']

/** The flag a kind of chat sits behind: friends' DMs and groups, or a lobby's and a match's chat. */
export const chatFlag = (kind: ChatKind): 'chat.friends.enabled' | 'chat.ingame.enabled' =>
  kind === 'dm' || kind === 'group' ? 'chat.friends.enabled' : 'chat.ingame.enabled'
type SystemLine = Pick<components['schemas']['ChatMessageData'], 'userId' | 'name' | 'detail' | 'byName'> & {
  event: NonNullable<components['schemas']['ChatMessageData']['event']>
}
export type ChatPush = ChatNewMessage | ChatTypingMessage | ChatReadMessage | ChatRemovedMessage

/** A refusal the API answers with: 404, 400, 429 or a 409 carrying its code. */
export class ChatError extends Error {
  constructor(
    readonly kind: 'not_found' | 'invalid' | 'too_many' | ConflictCode,
    message: string,
  ) {
    super(message)
  }
}

export interface ChatDeps {
  db: Kysely<Database>
  /** Whether the user has this kind of chat: a DM needs chat.friends.enabled, a lobby's or game's chat.ingame.enabled. */
  available: (userId: string, kind: ChatKind) => Promise<boolean>
  /** Sends a message to the user's /ws/me sockets. */
  push: (userId: string, msg: ChatPush) => void
  /** An open lobby's name and members; null once closed or unknown. */
  lobby: (lobbyId: string) => Promise<{ name: string; members: string[] } | null>
  /** The user's open lobby. */
  currentLobby: (userId: string) => Promise<string | null>
  /** A running game's name and who may watch it (canWatchSession); null once it is over. */
  game: (sessionId: string) => Promise<{ title: string; members: string[] } | null>
  now?: () => number
}

/** Who is in a chat and what it is called. A lobby's or game's chat has none once it is over. */
type Room = { chat: q.ChatRow; title: string; members: string[] }

export class ChatService {
  private readonly sent = new Map<string, number[]>()
  private readonly typed = new Map<string, number>()
  // The last text per chat and sender, for the repeat check
  private readonly lastText = new Map<string, { body: string; at: number }>()

  constructor(private readonly deps: ChatDeps) {}

  private get db() {
    return this.deps.db
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now()
  }

  /** The chat if the user is in it (a DM's two people, a group's or a lobby's members, a game's watchers), else not found. */
  private async room(userId: string, chatId: string): Promise<Room> {
    const chat = await q.getChat(this.db, chatId)
    const room = chat && (await this.roomOf(chat))
    if (!room || !room.members.includes(userId) || !(await this.deps.available(userId, room.chat.kind)))
      throw new ChatError('not_found', 'not found')
    return room
  }

  private async roomOf(chat: q.ChatRow): Promise<Room | null> {
    if (chat.kind === 'dm') {
      const members = [chat.user_a ?? '', chat.user_b ?? '']
      return { chat, title: '', members }
    }
    if (chat.kind === 'group') return { chat, title: chat.name ?? '', members: await q.memberIds(this.db, chat.id) }
    if (chat.kind === 'lobby') {
      const lobby = chat.lobby_id === null ? null : await this.deps.lobby(chat.lobby_id)
      return lobby && { chat, title: lobby.name, members: lobby.members }
    }
    const game = chat.game_session_id === null ? null : await this.deps.game(chat.game_session_id)
    return game && { chat, title: game.title, members: game.members }
  }

  /** Whether the two may message each other now; the reason when not. */
  private async dmRefusal(a: string, b: string): Promise<ConflictCode | null> {
    if (!(await areFriends(this.db, a, b))) return 'not_friend'
    if (await q.blockedEitherWay(this.db, a, b)) return 'blocked'
    const ready = await Promise.all([a, b].map(async u => (await this.deps.available(u, 'dm')) && (await q.acceptsMessages(this.db, u))))
    return ready.every(Boolean) ? null : 'unavailable'
  }

  /** Which of these people the user may message now: `dmRefusal` for a whole list at once. */
  private async sendableDms(userId: string, peerIds: string[]): Promise<Set<string>> {
    if (peerIds.length === 0 || !(await this.deps.available(userId, 'dm')) || !(await q.acceptsMessages(this.db, userId))) return new Set()
    const ok = await q.messageablePeers(this.db, userId, peerIds)
    const flags = await Promise.all([...ok].map(async p => [p, await this.deps.available(p, 'dm')] as const))
    return new Set(flags.filter(([, on]) => on).map(([p]) => p))
  }

  /** The rows as the API shows them, with whether the user may send in each. */
  private async summaries(userId: string, rows: q.ChatSummaryRow[], title: () => string): Promise<ChatSummary[]> {
    const sendable = await this.sendableDms(
      userId,
      rows.flatMap(r => (r.peer ? [r.peer.id] : [])),
    )
    return rows.map(({ name, ...r }) => ({ ...r, title: r.peer?.name ?? name ?? title(), canSend: !r.peer || sendable.has(r.peer.id) }))
  }

  private async summary(userId: string, room: Room): Promise<ChatSummary> {
    const rows = await q.chatSummaries(this.db, userId, { only: room.chat.id })
    const one = (await this.summaries(userId, rows, () => room.title)).at(0)
    if (!one) throw new ChatError('not_found', 'not found')
    return one
  }

  /** Your DMs with a line, your groups and your open lobby's chat, newest first. */
  async list(userId: string): Promise<ChatSummary[]> {
    const [dms, inGame] = await Promise.all([this.deps.available(userId, 'dm'), this.deps.available(userId, 'lobby')])
    const lobbyId = inGame ? await this.deps.currentLobby(userId) : null
    const lobby = lobbyId === null ? null : await this.deps.lobby(lobbyId)
    const lobbyChat = lobbyId === null || !lobby ? undefined : await q.ensureChat(this.db, ulid(), { kind: 'lobby', lobbyId })
    const rows = (await q.chatSummaries(this.db, userId, { dmsAnd: lobbyChat ? [lobbyChat.id] : [] })).filter(
      r => dms || chatFlag(r.kind) !== 'chat.friends.enabled',
    )
    return this.summaries(userId, rows, () => lobby?.name ?? '')
  }

  /** Opens (makes) the DM with a friend. An old thread with someone no longer a friend opens read only. */
  async openDm(userId: string, otherId: string): Promise<ChatSummary> {
    if (otherId === userId || !(await this.deps.available(userId, 'dm'))) throw new ChatError('not_found', 'not found')
    const [userA, userB] = dmPair(userId, otherId)
    const existing = await q.findChat(this.db, { kind: 'dm', userA, userB })
    if (!existing) {
      const refusal = await this.dmRefusal(userId, otherId)
      if (refusal === 'not_friend' && !(await q.userRef(this.db, otherId))) throw new ChatError('not_found', 'not found')
      if (refusal) throw new ChatError(refusal, refusalText(refusal))
    }
    const chat = existing ?? (await q.ensureChat(this.db, ulid(), { kind: 'dm', userA, userB }))
    return this.summary(userId, { chat, title: '', members: [userA, userB] })
  }

  async openLobby(userId: string, lobbyId: string): Promise<ChatSummary> {
    const lobby = await this.deps.lobby(lobbyId)
    if (!lobby || !lobby.members.includes(userId) || !(await this.deps.available(userId, 'lobby')))
      throw new ChatError('not_found', 'not found')
    const chat = await q.ensureChat(this.db, ulid(), { kind: 'lobby', lobbyId })
    return this.summary(userId, { chat, title: lobby.name, members: lobby.members })
  }

  async openGame(userId: string, sessionId: string): Promise<ChatSummary> {
    const game = await this.deps.game(sessionId)
    if (!game || !game.members.includes(userId) || !(await this.deps.available(userId, 'game')))
      throw new ChatError('not_found', 'not found')
    const chat = await q.ensureChat(this.db, ulid(), { kind: 'game', sessionId })
    return this.summary(userId, { chat, title: game.title, members: game.members })
  }

  // Groups

  /** Starts a group with some of the user's friends; a line says who made it. */
  async createGroup(userId: string, rawName: string, userIds: string[]): Promise<ChatSummary> {
    if (!(await this.deps.available(userId, 'group'))) throw new ChatError('not_found', 'not found')
    const name = groupName(rawName)
    const others = await this.addable(userId, userIds, 1)
    this.checkRate(userId)
    const chat = await q.createGroup(this.db, { id: ulid(), name, creatorId: userId, userIds: others })
    const me = await q.userRef(this.db, userId)
    await this.postSystem(chat.id, { event: 'created', userId, name: me?.name ?? '' })
    return this.summary(userId, { chat, title: name, members: [userId, ...others] })
  }

  /** Adds some of the user's friends to a group they are in, a line each. */
  async addMembers(userId: string, chatId: string, userIds: string[]): Promise<void> {
    const room = await this.group(userId, chatId)
    const fresh = await this.addable(
      userId,
      userIds.filter(u => !room.members.includes(u)),
      room.members.length,
    )
    this.checkRate(userId)
    const inserted = await q.addMembers(this.db, chatId, fresh, userId, CHAT_RULES.groupMax)
    if (inserted === null) throw new ChatError('invalid', `A group has up to ${CHAT_RULES.groupMax} people`)
    const added = new Set(inserted)
    const members = (await q.membersOf(this.db, [chatId])).get(chatId) ?? []
    const byName = members.find(m => m.id === userId)?.name ?? ''
    for (const m of members.filter(m => added.has(m.id)))
      await this.postSystem(chatId, { event: 'added', userId: m.id, name: m.name, byName })
  }

  /** Leaves a group; the others get a line, the last one out deletes it. */
  async leaveGroup(userId: string, chatId: string): Promise<void> {
    await this.group(userId, chatId)
    const me = await q.userRef(this.db, userId)
    if (!(await q.leaveGroup(this.db, chatId, userId))) await this.postSystem(chatId, { event: 'left', userId, name: me?.name ?? '' })
  }

  async renameGroup(userId: string, chatId: string, rawName: string): Promise<void> {
    const room = await this.group(userId, chatId)
    const name = groupName(rawName)
    if (name === room.title) return
    this.checkRate(userId)
    await q.renameGroup(this.db, chatId, name)
    const me = await q.userRef(this.db, userId)
    await this.postSystem(chatId, { event: 'renamed', userId, name: me?.name ?? '', detail: name })
  }

  private async group(userId: string, chatId: string): Promise<Room> {
    const room = await this.room(userId, chatId)
    if (room.chat.kind !== 'group') throw new ChatError('not_found', 'not found')
    return room
  }

  /** The people the user may add to a group of `size`: their friends who accept messages, no block, up to the limit. */
  private async addable(userId: string, userIds: string[], size: number): Promise<string[]> {
    const wanted = [...new Set(userIds)].filter(u => u !== userId)
    if (wanted.length === 0) throw new ChatError('invalid', 'Pick at least one friend')
    if (size + wanted.length > CHAT_RULES.groupMax) throw new ChatError('invalid', `A group has up to ${CHAT_RULES.groupMax} people`)
    const ok = await this.sendableDms(userId, wanted)
    if (wanted.some(u => !ok.has(u))) throw new ChatError('invalid', 'You can only add friends who can get messages')
    return wanted
  }

  async page(userId: string, chatId: string, before: string | null): Promise<ChatPage> {
    const room = await this.room(userId, chatId)
    return q.messagePage(this.db, room.chat.id, userId, before, CHAT_RULES.page)
  }

  /** Sends text, or shares a finished game the sender played (or one of its legs). */
  async send(
    userId: string,
    chatId: string,
    input: { clientId: string; text?: string; gameId?: string; leg?: number },
  ): Promise<q.ChatMessage> {
    const room = await this.room(userId, chatId)
    if (room.chat.kind === 'dm') {
      const peer = room.members.find(m => m !== userId) ?? ''
      const refusal = await this.dmRefusal(userId, peer)
      if (refusal) throw new ChatError(refusal, refusalText(refusal))
    }
    const retried = await q.messageByClient(this.db, userId, input.clientId)
    if (retried) return q.toMessage(retried, userId)
    const content = await this.content(room, userId, input)
    // A refused repeat doesn't count against the rate
    if (content.kind === 'text') this.checkRepeat(`${chatId}:${userId}`, content.body)
    this.checkRate(userId)
    const { message, created } = await q.insertMessage(this.db, { chatId, senderId: userId, clientId: input.clientId, ...content })
    if (created) {
      await q.markRead(this.db, chatId, userId, message.id)
      await this.broadcast(room, userId, viewer => ({ type: 'chat.message', message: q.toMessage(message, viewer) }))
    }
    return q.toMessage(message, userId)
  }

  private async content(room: Room, userId: string, input: { text?: string; gameId?: string; leg?: number }) {
    if (input.gameId !== undefined) {
      if (input.text !== undefined) throw new ChatError('invalid', 'Send text or a game, not both')
      // Its people may then open the game (getViewableGame), so only into a DM or a group
      if (room.chat.kind !== 'dm' && room.chat.kind !== 'group') throw new ChatError('invalid', 'Games are shared with friends or a group')
      const preview = await sharePreview(this.db, userId, { gameId: input.gameId, leg: input.leg }, warn)
      if (!preview) throw new ChatError('invalid', 'You can only share a finished game you played, or one of its X01 legs')
      return { kind: 'share' as const, data: { gameId: input.gameId, ...(input.leg !== undefined && { leg: input.leg }), preview } }
    }
    if (input.leg !== undefined) throw new ChatError('invalid', 'A leg is shared with its game')
    const body = cleanMessage(input.text ?? '')
    if (body === null) throw new ChatError('invalid', `A message has 1 to ${CHAT_RULES.maxLength} characters`)
    return { kind: 'text' as const, body }
  }

  private checkRate(userId: string): void {
    const now = this.now()
    const recent = (this.sent.get(userId) ?? []).filter(t => now - t < CHAT_RULES.burstMs)
    if (recent.length >= CHAT_RULES.burst) throw new ChatError('too_many', 'Slow down a little')
    recent.push(now)
    this.sent.set(userId, recent)
  }

  private checkRepeat(key: string, body: string): void {
    const now = this.now()
    const last = this.lastText.get(key)
    if (last && last.body === body && now - last.at < CHAT_RULES.repeatMs) throw new ChatError('repeat', 'You just sent that')
    this.lastText.set(key, { body, at: now })
    forgetOlder(this.lastText, now, CHAT_RULES.repeatMs, v => v.at)
  }

  /** Pushes to everyone in the room the flag is on for, except who blocked `senderId`. */
  private async broadcast(room: Room, senderId: string | null, build: (viewerId: string) => ChatPush): Promise<void> {
    const blockers = senderId === null ? new Set<string>() : await q.blockersOf(this.db, senderId, room.members)
    await Promise.all(
      room.members
        .filter(m => !blockers.has(m))
        .map(async m => {
          if (await this.deps.available(m, room.chat.kind)) this.deps.push(m, build(m))
        }),
    )
  }

  /** Posts a line in the name of nobody (a lobby's, game's or group's events); nothing when the chat is gone. */
  async postSystem(chatId: string, data: SystemLine) {
    const chat = await q.getChat(this.db, chatId)
    const room = chat && (await this.roomOf(chat))
    if (!room) return
    const { message } = await q.insertMessage(this.db, { chatId, senderId: null, kind: 'system', data })
    await this.broadcast(room, null, viewer => ({ type: 'chat.message', message: q.toMessage(message, viewer) }))
  }

  /** A lobby invite between two people who may message each other shows as a card in their DM. */
  async postInvite(invite: LobbyInviteSent): Promise<void> {
    if ((await this.dmRefusal(invite.inviterId, invite.inviteeId)) !== null) return
    const [userA, userB] = dmPair(invite.inviterId, invite.inviteeId)
    const chat = await q.ensureChat(this.db, ulid(), { kind: 'dm', userA, userB })
    const data = {
      lobbyId: invite.lobbyId,
      inviteId: invite.inviteId,
      inviteeId: invite.inviteeId,
      name: invite.lobbyName,
      ...(invite.nextGame && { mode: invite.nextGame.gameId, config: invite.nextGame.config }),
    }
    const { message } = await q.insertMessage(this.db, { chatId: chat.id, senderId: invite.inviterId, kind: 'invite', data })
    await q.markRead(this.db, chat.id, invite.inviterId, message.id)
    const room = { chat, title: '', members: [userA, userB] }
    await this.broadcast(room, invite.inviterId, viewer => ({ type: 'chat.message', message: q.toMessage(message, viewer) }))
  }

  /** Someone joined a lobby: their invite cards to it say so (pushed again, the client replaces them by id). */
  async joined(lobbyId: string, userId: string): Promise<void> {
    for (const message of await q.markInvitesJoined(this.db, lobbyId, userId)) {
      const chat = await q.getChat(this.db, message.conversation_id)
      const room = chat && (await this.roomOf(chat))
      if (room) await this.broadcast(room, null, viewer => ({ type: 'chat.message', message: q.toMessage(message, viewer) }))
    }
  }

  async read(userId: string, chatId: string, messageId: string): Promise<void> {
    const room = await this.room(userId, chatId)
    await q.markRead(this.db, chatId, userId, messageId)
    const msg: ChatReadMessage = { type: 'chat.read', chatId, userId, messageId }
    // Your own tabs drop the count; in a DM the other side shows Seen
    const to = room.chat.kind === 'dm' ? room.members : [userId]
    for (const m of to) if (await this.deps.available(m, room.chat.kind)) this.deps.push(m, msg)
  }

  async typing(userId: string, chatId: string): Promise<void> {
    const room = await this.room(userId, chatId)
    const key = `${chatId}:${userId}`
    const now = this.now()
    if (now - (this.typed.get(key) ?? 0) < CHAT_RULES.typingMs) return
    this.typed.set(key, now)
    forgetOlder(this.typed, now, CHAT_RULES.typingMs, t => t)
    const user = await q.userRef(this.db, userId)
    if (!user) return
    const others = { ...room, members: room.members.filter(m => m !== userId) }
    await this.broadcast(others, userId, () => ({ type: 'chat.typing', chatId, user }))
  }

  async mute(userId: string, chatId: string, muted: boolean): Promise<void> {
    await this.room(userId, chatId)
    await q.setMuted(this.db, chatId, userId, muted)
  }

  /** Reports someone else's line in a chat the reporter is in. */
  async report(userId: string, messageId: string, reason: string): Promise<void> {
    const message = await q.getMessage(this.db, messageId)
    if (!message) throw new ChatError('not_found', 'not found')
    await this.room(userId, message.conversation_id)
    if (message.sender_id === null || message.sender_id === userId)
      throw new ChatError('invalid', 'You can only report what someone else wrote')
    const text = cleanMessage(reason) ?? ''
    await q.insertReport(this.db, { id: ulid(), messageId, reporterId: userId, reason: text })
  }

  async block(userId: string, otherId: string): Promise<void> {
    if (otherId === userId) throw new ChatError('invalid', "You can't block yourself")
    if (!(await q.userRef(this.db, otherId))) throw new ChatError('not_found', 'not found')
    await q.block(this.db, userId, otherId)
  }

  unblock(userId: string, otherId: string): Promise<void> {
    return q.unblock(this.db, userId, otherId)
  }

  blocks(userId: string): Promise<UserRef[]> {
    return q.blockedUsers(this.db, userId)
  }

  // Moderation

  async reports(): Promise<ChatReport[]> {
    const open = await q.openReports(this.db)
    return Promise.all(
      open.map(async r => {
        const context = await q.aroundMessage(this.db, r.message, 5)
        return {
          id: r.id,
          reason: r.reason,
          createdAt: r.createdAt.toISOString(),
          reporter: r.reporter,
          message: q.toMessage(r.message, null),
          context: context.map(m => q.toMessage(m, null)),
          chat: { kind: r.chat.kind, title: await this.reportTitle(r.chat) },
        }
      }),
    )
  }

  /** A reported chat's name for the moderators: the two people of a DM, else the lobby's or game's name ('' once it is over). */
  private async reportTitle(chat: q.ChatRow): Promise<string> {
    if (chat.kind !== 'dm') return (await this.roomOf(chat))?.title ?? ''
    const people = await Promise.all([chat.user_a, chat.user_b].flatMap(id => (id === null ? [] : [q.userRef(this.db, id)])))
    return people.map(p => p?.name ?? 'a deleted account').join(' & ')
  }

  async dismiss(moderatorId: string, reportId: string): Promise<void> {
    if (!(await q.dismissReport(this.db, reportId, moderatorId))) throw new ChatError('not_found', 'not found')
  }

  async remove(moderatorId: string, messageId: string): Promise<void> {
    const message = await q.getMessage(this.db, messageId)
    if (!message || !(await q.removeMessage(this.db, messageId, moderatorId))) throw new ChatError('not_found', 'not found')
    const chat = await q.getChat(this.db, message.conversation_id)
    const room = chat && (await this.roomOf(chat))
    if (room) await this.broadcast(room, null, () => ({ type: 'chat.removed', chatId: room.chat.id, messageId }))
  }
}

/** Keeps a per-person map from growing without bound: past 10 000 entries, drops the ones older than `ms`. */
function forgetOlder<V>(map: Map<string, V>, now: number, ms: number, at: (v: V) => number): void {
  if (map.size > 10_000) for (const [k, v] of map) if (now - at(v) >= ms) map.delete(k)
}

function groupName(raw: string): string {
  const name = cleanGroupName(raw)
  if (name === null) throw new ChatError('invalid', `A group's name has 1 to ${CHAT_RULES.groupNameMax} characters`)
  return name
}

function refusalText(code: ConflictCode): string {
  switch (code) {
    case 'not_friend':
      return 'Only friends can message each other'
    case 'blocked':
      return "You can't message each other"
    case 'unavailable':
      return "They can't get messages right now"
    case 'repeat':
      return 'You just sent that'
  }
}
