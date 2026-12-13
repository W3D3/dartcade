// The signed-in user's chats: the list, each opened thread, what is being sent, who is typing.
// Loaded over REST, kept current by the chat pushes on /ws/me (ChatHost feeds them in).
import { untrack } from 'svelte'
import { api, type ChatMessage, type ChatSummary, type UserRef } from '$lib/api'
import type { ChatNewMessage, ChatReadMessage, ChatRemovedMessage, ChatTypingMessage } from '$lib/api/lobby-ws'
import { mergeMessages, newClientId, nowIso, unreadTotal, type PendingMessage } from './view'

export type ChatPush = ChatNewMessage | ChatTypingMessage | ChatReadMessage | ChatRemovedMessage
export type Thread = { messages: ChatMessage[]; pending: PendingMessage[]; more: boolean; loading: boolean }

// How long a typing push shows "typing…" without another one
const TYPING_MS = 5000
// A typing push goes out at most this often (the server drops more anyway)
const TYPING_SEND_MS = 2000

/** Why a send failed, in words for the line under the bubble. */
export function sendError(status: number, body: { error?: string } | undefined): string {
  if (status === 429) return 'Slow down a little'
  return body?.error ?? 'Not sent'
}

export class ChatStore {
  myId = $state<string | null>(null)
  chats = $state<ChatSummary[]>([])
  loaded = $state(false)
  /** Who you blocked (the menu offers Unblock for them, Settings lists them). */
  blocked = $state<UserRef[]>([])
  threads = $state<Partial<Record<string, Thread>>>({})
  /** Who is typing in each chat; each entry clears itself TYPING_MS after the last push. */
  typing = $state<Partial<Record<string, string>>>({})
  private typingTimers: Partial<Record<string, ReturnType<typeof setTimeout>>> = {}
  /** The chats on screen right now: their new lines are read at once and never toast. */
  visible = $state<string[]>([])
  private lastTyping: Partial<Record<string, number>> = {}
  // The newest line each chat was marked read up to here (no second POST for it)
  private readTo: Partial<Record<string, number>> = {}

  /**
   * A screen showing the chat mounted: its lines are read at once and never toast. One entry per
   * screen, so with two screens on it (a page and a drawer) it stays visible until both are gone.
   * untrack: a caller's effect must not re-run on its own write.
   */
  show(chatId: string): void {
    this.visible = [...untrack(() => this.visible), chatId]
  }

  /** Shown to the player right now: a screen shows it and the browser tab is in front. */
  onScreen(chatId: string): boolean {
    return this.visible.includes(chatId) && (typeof document === 'undefined' || document.visibilityState === 'visible')
  }

  /** The browser tab came back: what is on screen is read now. */
  async readOnScreen(): Promise<void> {
    await Promise.all(this.visible.filter((id, i, all) => all.indexOf(id) === i && this.onScreen(id)).map(id => this.read(id)))
  }

  /** A screen showing the chat unmounted: its one entry goes. */
  hide(chatId: string): void {
    const i = this.visible.indexOf(chatId)
    if (i !== -1) this.visible = [...this.visible.slice(0, i), ...this.visible.slice(i + 1)]
  }

  get unread(): number {
    return unreadTotal(this.chats)
  }

  /** A match's chat, held apart from `chats` (the list, the badge, the drawer): only its match screen shows it. */
  games = $state<Partial<Record<string, ChatSummary>>>({})
  // Chats a line came in for that this store doesn't know: tried once, then their lines are dropped
  private unknown: Partial<Record<string, true>> = {}
  /** Called once with a friend's first line when the list caught up with it (ChatHost toasts it). */
  onArrived: ((message: ChatMessage) => void) | null = null

  chat(id: string): ChatSummary | undefined {
    return this.chats.find(c => c.id === id) ?? this.games[id]
  }

  /** In the Chats list (a DM or the lobby's chat), not a match's. */
  listed(id: string): boolean {
    return this.chats.some(c => c.id === id)
  }

  async start(myId: string): Promise<void> {
    this.myId = myId
    await this.load()
  }

  reset(): void {
    this.myId = null
    this.chats = []
    this.games = {}
    this.unknown = {}
    this.blocked = []
    this.loaded = false
    this.threads = {}
    for (const id of Object.keys(this.typingTimers)) clearTimeout(this.typingTimers[id])
    this.typingTimers = {}
    this.typing = {}
    this.visible = []
    this.readTo = {}
    this.lastTyping = {}
  }

  async load(): Promise<void> {
    const [list, blocks] = await Promise.all([api.GET('/api/chat'), api.GET('/api/chat/blocks')])
    if (blocks.data) this.blocked = blocks.data.users
    if (!list.data) return
    this.chats = list.data.chats
    this.loaded = true
    // A chat opened before its summary was here (a reload on its page) or while this list was in
    // flight comes back with the server's old count: read it again
    void this.readOnScreen()
  }

  private upsertChat(summary: ChatSummary): void {
    const i = this.chats.findIndex(c => c.id === summary.id)
    if (i === -1) this.chats = [summary, ...this.chats]
    else this.chats[i] = summary
  }

  /** Opens (makes) the DM with a friend; null with the server's reason when it refused. */
  async openDm(userId: string): Promise<{ chat: ChatSummary } | { error: string }> {
    const { data, error } = await api.PUT('/api/chat/dm/{userId}', { params: { path: { userId } } })
    if (!data) return { error: error.error }
    this.upsertChat(data)
    return { chat: data }
  }

  /** Starts a group with some of your friends. */
  async createGroup(name: string, userIds: string[]): Promise<{ chat: ChatSummary } | { error: string }> {
    const { data, error } = await api.POST('/api/chat/groups', { body: { name, userIds } })
    if (!data) return { error: error.error }
    this.upsertChat(data)
    return { chat: data }
  }

  /** Adds friends to a group; null when it worked, else why not. */
  async addMembers(chatId: string, userIds: string[]): Promise<string | null> {
    const { response, error } = await api.POST('/api/chat/{chatId}/members', { params: { path: { chatId } }, body: { userIds } })
    return response.ok ? null : (error?.error ?? 'Could not add them')
  }

  async renameGroup(chatId: string, name: string): Promise<string | null> {
    const { response, error } = await api.PATCH('/api/chat/{chatId}', { params: { path: { chatId } }, body: { name } })
    return response.ok ? null : (error?.error ?? 'Could not rename it')
  }

  /** Leaves a group: it goes from your list at once. */
  async leaveGroup(chatId: string): Promise<boolean> {
    const { response } = await api.DELETE('/api/chat/{chatId}/members/me', { params: { path: { chatId } } })
    if (!response.ok) return false
    this.chats = this.chats.filter(c => c.id !== chatId)
    this.threads[chatId] = undefined
    // Someone may add you back: their line has to load the group again
    this.unknown[chatId] = undefined
    return true
  }

  async openLobby(lobbyId: string): Promise<ChatSummary | null> {
    const { data } = await api.GET('/api/chat/lobby/{lobbyId}', { params: { path: { lobbyId } } })
    if (data) this.upsertChat(data)
    return data ?? null
  }

  /** A running game's chat (its players and, for a lobby game, the lobby); null when you aren't in it. */
  async openGame(sessionId: string): Promise<ChatSummary | null> {
    const { data } = await api.GET('/api/chat/game/{sessionId}', { params: { path: { sessionId } } })
    if (data) this.games[data.id] = data
    return data ?? null
  }

  /** The match screen closed: its chat goes (the game's room on the server goes with the game). */
  closeGame(chatId: string): void {
    this.games[chatId] = undefined
  }

  /** Loads the newest page of a thread the first time it is shown. */
  async ensureThread(chatId: string): Promise<void> {
    if (this.threads[chatId]) return
    const thread = $state<Thread>({ messages: [], pending: [], more: false, loading: true })
    this.threads[chatId] = thread
    const { data } = await api.GET('/api/chat/{chatId}/messages', { params: { path: { chatId } } })
    thread.loading = false
    if (!data) return
    thread.messages = mergeMessages(thread.messages, data.messages)
    thread.more = data.more
  }

  async older(chatId: string): Promise<void> {
    const thread = this.threads[chatId]
    if (!thread || thread.loading || !thread.more) return
    thread.loading = true
    const before = thread.messages.at(0)?.id
    const { data } = await api.GET('/api/chat/{chatId}/messages', { params: { path: { chatId }, query: { before } } })
    thread.loading = false
    if (!data) return
    thread.messages = mergeMessages(thread.messages, data.messages)
    thread.more = data.more
  }

  /** Shows the line at once and sends it; a refusal leaves it failed, to retry or discard. */
  async send(chatId: string, text: string): Promise<void> {
    const thread = this.threads[chatId]
    if (!thread || text.trim() === '') return
    const pending: PendingMessage = { clientId: newClientId(), text, failed: false, at: nowIso() }
    thread.pending.push(pending)
    await this.post(chatId, pending)
  }

  async retry(chatId: string, clientId: string): Promise<void> {
    const pending = this.threads[chatId]?.pending.find(p => p.clientId === clientId)
    if (!pending) return
    pending.failed = false
    pending.error = undefined
    await this.post(chatId, pending)
  }

  discard(chatId: string, clientId: string): void {
    const thread = this.threads[chatId]
    if (thread) thread.pending = thread.pending.filter(p => p.clientId !== clientId)
  }

  private async post(chatId: string, pending: PendingMessage): Promise<void> {
    const res = await api
      .POST('/api/chat/{chatId}/messages', { params: { path: { chatId } }, body: { clientId: pending.clientId, text: pending.text } })
      .catch(() => null)
    const kept = this.threads[chatId]?.pending.find(p => p.clientId === pending.clientId)
    if (res?.data) {
      this.add(res.data)
      return
    }
    if (kept) {
      kept.failed = true
      kept.error = res ? sendError(res.response.status, res.error) : 'No connection'
    }
  }

  /** Shares a finished game you played, or one of its X01 legs; null when it worked, else why not. */
  async shareGame(chatId: string, gameId: string, leg?: number): Promise<string | null> {
    const { data, error } = await api.POST('/api/chat/{chatId}/messages', {
      params: { path: { chatId } },
      body: { clientId: newClientId(), gameId, leg },
    })
    if (data) this.add(data)
    return data ? null : error.error
  }

  /**
   * Marks the chat read up to its newest line: drops the count and tells the server (the friend's
   * Seen), also when the line came in while the chat was open and so never counted.
   */
  async read(chatId: string): Promise<void> {
    const chat = this.chat(chatId)
    const last = this.threads[chatId]?.messages.at(-1) ?? chat?.last
    if (!chat || !last) return
    chat.unread = 0
    if (Number(last.id) <= (this.readTo[chatId] ?? 0)) return
    this.readTo[chatId] = Number(last.id)
    await api.POST('/api/chat/{chatId}/read', { params: { path: { chatId } }, body: { messageId: last.id } })
  }

  /** Tells the others you type, at most every 2 s. */
  typed(chatId: string): void {
    const now = Date.now()
    if (now - (this.lastTyping[chatId] ?? 0) < TYPING_SEND_MS) return
    this.lastTyping[chatId] = now
    void api.POST('/api/chat/{chatId}/typing', { params: { path: { chatId } } }).catch(() => undefined)
  }

  /** Who is typing in the chat now, or null. */
  typingIn(chatId: string): string | null {
    return this.typing[chatId] ?? null
  }

  private stopTyping(chatId: string): void {
    clearTimeout(this.typingTimers[chatId])
    this.typing[chatId] = undefined
  }

  async mute(chatId: string, muted: boolean): Promise<void> {
    const chat = this.chat(chatId)
    if (chat) chat.muted = muted
    await api.PUT('/api/chat/{chatId}/mute', { params: { path: { chatId } }, body: { muted } })
  }

  async block(userId: string): Promise<boolean> {
    const { response } = await api.PUT('/api/chat/blocks/{userId}', { params: { path: { userId } } })
    if (response.ok) await this.load()
    return response.ok
  }

  async unblock(userId: string): Promise<boolean> {
    const { response } = await api.DELETE('/api/chat/blocks/{userId}', { params: { path: { userId } } })
    if (response.ok) await this.load()
    return response.ok
  }

  async report(messageId: string, reason: string): Promise<boolean> {
    const { response } = await api.POST('/api/chat/messages/{messageId}/report', { params: { path: { messageId } }, body: { reason } })
    return response.ok
  }

  /**
   * A message the server confirmed or pushed: into its thread (replacing an updated copy, like an
   * invite card once the friend joined) and the list. True when it is new here, not a copy.
   */
  private add(message: ChatMessage): boolean {
    const thread = this.threads[message.chatId]
    const chat = this.chat(message.chatId)
    const fresh = !(thread?.messages.some(m => m.id === message.id) ?? false) && Number(message.id) > Number(chat?.last?.id ?? 0)
    if (thread) {
      thread.messages = mergeMessages(thread.messages, [message])
      if (message.clientId) thread.pending = thread.pending.filter(p => p.clientId !== message.clientId)
    }
    if (!chat) {
      // Unknown here: a friend's first line (the list has it after a load), or a match this tab has
      // no match screen for (a lobby member watching): one load, then its lines are dropped
      if (!this.unknown[message.chatId]) {
        this.unknown[message.chatId] = true
        void this.load().then(() => {
          if (this.listed(message.chatId) && message.sender && message.sender.id !== this.myId) this.onArrived?.(message)
        })
      }
      return false
    }
    // A match's chat counts for its own button only, never the list
    if (!this.listed(message.chatId)) {
      if (fresh && message.sender?.id !== this.myId && !this.onScreen(message.chatId)) chat.unread += 1
      if (fresh) chat.last = message
      if (message.sender) this.stopTyping(message.chatId)
      return fresh
    }
    if (fresh) {
      chat.last = message
      this.chats = [chat, ...this.chats.filter(c => c !== chat)]
      if (message.sender?.id !== this.myId && !this.onScreen(message.chatId)) chat.unread += 1
    } else if (chat.last?.id === message.id) chat.last = message
    if (message.sender) this.stopTyping(message.chatId)
    return fresh
  }

  /** Applies a /ws/me chat push; a new line from someone else is returned (for a toast). */
  receive(push: ChatPush): ChatMessage | null {
    switch (push.type) {
      case 'chat.message': {
        const fresh = this.add(push.message)
        // Someone joined, left or renamed a group: its members and name in the list
        if (push.message.kind === 'system' && this.chat(push.message.chatId)?.kind === 'group') void this.load()
        if (this.onScreen(push.message.chatId)) void this.read(push.message.chatId)
        return fresh && push.message.sender && push.message.sender.id !== this.myId ? push.message : null
      }
      case 'chat.typing': {
        const chatId = push.chatId
        clearTimeout(this.typingTimers[chatId])
        this.typing[chatId] = push.user.name
        this.typingTimers[chatId] = setTimeout(() => this.stopTyping(chatId), TYPING_MS)
        return null
      }
      case 'chat.read': {
        const chat = this.chat(push.chatId)
        if (!chat) return null
        if (push.userId === this.myId) chat.unread = 0
        else chat.peerReadId = push.messageId
        return null
      }
      case 'chat.removed': {
        const m = this.threads[push.chatId]?.messages.find(x => x.id === push.messageId)
        if (m) {
          m.removed = true
          m.body = ''
        }
        const chat = this.chat(push.chatId)
        if (chat?.last?.id === push.messageId) chat.last = { ...chat.last, removed: true, body: '' }
        return null
      }
    }
  }
}

/** The app's one chat store (ChatHost starts it for the signed-in user while chat is on). */
export const chat = new ChatStore()
