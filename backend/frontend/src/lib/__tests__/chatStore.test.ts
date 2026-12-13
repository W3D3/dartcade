import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatMessage, ChatSummary } from '$lib/api'

type Res = { data?: unknown; error?: unknown; response: { status: number; ok: boolean } }
const ok = (data: unknown): Res => ({ data, response: { status: 200, ok: true } })
const refused = (status: number, error: unknown): Res => ({ error, response: { status, ok: false } })
const routes = vi.hoisted(() => ({ handle: (_m: string, _p: string, _o: unknown): Promise<unknown> => Promise.resolve({}) }))
vi.mock('$lib/api', () => ({
  api: {
    GET: (p: string, o: unknown) => routes.handle('GET', p, o),
    POST: (p: string, o: unknown) => routes.handle('POST', p, o),
    PUT: (p: string, o: unknown) => routes.handle('PUT', p, o),
    DELETE: (p: string, o: unknown) => routes.handle('DELETE', p, o),
  },
}))

const { ChatStore } = await import('$lib/chat/store.svelte')

const user = (id: string) => ({ id, name: id, avatar: { kind: 'none' as const } })
const message = (id: string, from: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  chatId: 'c1',
  kind: 'text',
  body: `line ${id}`,
  createdAt: new Date().toISOString(),
  removed: false,
  sender: user(from),
  ...extra,
})
const dm: ChatSummary = {
  id: 'c1',
  kind: 'dm',
  title: 'lena',
  peer: user('lena'),
  lobbyId: null,
  gameId: null,
  last: message('1', 'lena'),
  unread: 0,
  muted: false,
  members: null,
  peerReadId: '0',
  canSend: true,
}

let posts: { path: string; body: unknown }[]
let sendAnswer: (body: { clientId: string; text: string }) => Res

beforeEach(() => {
  posts = []
  sendAnswer = b => ok(message('9', 'ann', { body: b.text, clientId: b.clientId }))
  routes.handle = (method, path, o) => {
    const body = (o as { body?: unknown } | undefined)?.body
    if (method === 'POST') posts.push({ path, body })
    if (method === 'GET' && path === '/api/chat') return Promise.resolve(ok({ chats: [structuredClone(dm)] }))
    if (method === 'GET' && path === '/api/chat/blocks') return Promise.resolve(ok({ users: [] }))
    if (method === 'GET') return Promise.resolve(ok({ messages: [message('1', 'lena')], more: false }))
    if (path === '/api/chat/{chatId}/messages') return Promise.resolve(sendAnswer(body as { clientId: string; text: string }))
    return Promise.resolve(ok(undefined))
  }
})

const thread = (store: InstanceType<typeof ChatStore>) => {
  const t = store.threads.c1
  if (!t) throw new Error('thread c1 not loaded')
  return t
}

async function started() {
  const store = new ChatStore()
  await store.start('ann')
  await store.ensureThread('c1')
  return store
}

describe('sending', () => {
  it('shows the line at once and swaps in the server copy', async () => {
    const store = await started()
    const sending = store.send('c1', 'Deal. Same time?')
    expect(thread(store).pending.map(p => p.text)).toEqual(['Deal. Same time?'])
    await sending
    expect(thread(store).pending).toEqual([])
    expect(thread(store).messages.at(-1)?.body).toBe('Deal. Same time?')
    expect(store.chat('c1')?.last?.id).toBe('9')
  })

  it('keeps a refused line as failed with why, and retries it with the same client id', async () => {
    const store = await started()
    sendAnswer = () => refused(429, { error: 'Slow down a little' })
    await store.send('c1', 'gg')
    const [p] = thread(store).pending
    expect(p).toMatchObject({ failed: true, error: 'Slow down a little' })
    sendAnswer = b => ok(message('9', 'ann', { body: b.text, clientId: b.clientId }))
    await store.retry('c1', p.clientId)
    const ids = posts.filter(x => x.path === '/api/chat/{chatId}/messages').map(x => (x.body as { clientId: string }).clientId)
    expect(ids).toEqual([p.clientId, p.clientId])
    expect(thread(store).pending).toEqual([])
  })

  it('drops a failed line on discard', async () => {
    const store = await started()
    sendAnswer = () => refused(409, { error: "They can't get messages right now", code: 'unavailable' })
    await store.send('c1', 'hello?')
    store.discard('c1', thread(store).pending[0].clientId)
    expect(thread(store).pending).toEqual([])
  })
})

describe('pushes', () => {
  it("counts a friend's new line as unread and returns it for a toast, unless the chat is on screen", async () => {
    const store = await started()
    expect(store.receive({ type: 'chat.message', message: message('2', 'lena') })?.id).toBe('2')
    expect(store.unread).toBe(1)
    store.visible = ['c1']
    store.receive({ type: 'chat.message', message: message('3', 'lena') })
    expect(store.chat('c1')?.unread).toBe(0)
    expect(posts.some(p => p.path === '/api/chat/{chatId}/read')).toBe(true)
  })

  it('tells the server it read a line that arrived in the open chat (the friend sees Seen)', async () => {
    const store = await started()
    store.visible = ['c1']
    posts = []
    store.receive({ type: 'chat.message', message: message('2', 'lena') })
    await Promise.resolve()
    expect(posts).toEqual([{ path: '/api/chat/{chatId}/read', body: { messageId: '2' } }])
    await store.read('c1')
    expect(posts).toHaveLength(1)
  })

  it('reads the open chat once the list arrives after it (a reload on a chat page)', async () => {
    const store = new ChatStore()
    store.show('c1')
    await store.read('c1')
    routes.handle = (m, p) =>
      Promise.resolve(
        m === 'GET' && p === '/api/chat'
          ? ok({ chats: [{ ...structuredClone(dm), unread: 3 }] })
          : m === 'GET' && p === '/api/chat/blocks'
            ? ok({ users: [] })
            : ok(undefined),
      )
    await store.start('ann')
    await Promise.resolve()
    expect(store.chat('c1')?.unread).toBe(0)
  })

  it('keeps a chat visible while any screen still shows it', async () => {
    const store = await started()
    store.show('c1')
    store.show('c1')
    store.hide('c1')
    store.receive({ type: 'chat.message', message: message('2', 'lena') })
    expect(store.chat('c1')?.unread).toBe(0)
    store.hide('c1')
    store.receive({ type: 'chat.message', message: message('3', 'lena') })
    expect(store.chat('c1')?.unread).toBe(1)
  })

  it('counts a line as unread while the browser tab is in the background, and reads it on return', async () => {
    const store = await started()
    store.show('c1')
    vi.stubGlobal('document', { visibilityState: 'hidden' })
    store.receive({ type: 'chat.message', message: message('2', 'lena') })
    expect(store.chat('c1')?.unread).toBe(1)
    vi.stubGlobal('document', { visibilityState: 'visible' })
    await store.readOnScreen()
    expect(store.chat('c1')?.unread).toBe(0)
    vi.unstubAllGlobals()
  })

  it("keeps a match's chat out of the list and the badge, and drops it when the match screen goes", async () => {
    const store = await started()
    const game = { ...dm, id: 'g1', kind: 'game' as const, title: 'X01', peer: null, gameId: 's1', last: null, peerReadId: null }
    const handle = routes.handle
    routes.handle = (method, path, o) => (path === '/api/chat/game/{sessionId}' ? Promise.resolve(ok(game)) : handle(method, path, o))
    await store.openGame('s1')
    expect(store.chats.map(c => c.id)).toEqual(['c1'])
    store.receive({ type: 'chat.message', message: { ...message('5', 'lena'), chatId: 'g1' } })
    expect(store.chat('g1')?.unread).toBe(1)
    expect(store.unread).toBe(0)
    store.closeGame('g1')
    expect(store.chat('g1')).toBeUndefined()
  })

  it('loads the list once for a chat it does not know, then drops its lines; a new friend chat still toasts', async () => {
    const store = await started()
    const arrived: string[] = []
    store.onArrived = m => {
      arrived.push(m.chatId)
    }
    let lists = 0
    const handle = routes.handle
    routes.handle = (method, path, o) => {
      if (method === 'GET' && path === '/api/chat') lists += 1
      return handle(method, path, o)
    }
    const other = (id: string) => ({ ...message(id, 'max'), chatId: 'x9' })
    expect(store.receive({ type: 'chat.message', message: other('7') })).toBeNull()
    expect(store.receive({ type: 'chat.message', message: other('8') })).toBeNull()
    await vi.waitFor(() => expect(lists).toBe(1))
    expect(arrived).toEqual([])
    expect(store.unread).toBe(0)

    // A friend's first line: the reload brings the chat, and it is handed over for a toast
    routes.handle = (method, path, o) =>
      method === 'GET' && path === '/api/chat'
        ? Promise.resolve(ok({ chats: [{ ...dm, id: 'c2', unread: 1, last: { ...message('9', 'max'), chatId: 'c2' } }] }))
        : handle(method, path, o)
    store.receive({ type: 'chat.message', message: { ...message('9', 'max'), chatId: 'c2' } })
    await vi.waitFor(() => expect(arrived).toEqual(['c2']))
    // Once: later lines, list reloads and opening or closing the thread don't hand it over again
    store.receive({ type: 'chat.message', message: { ...message('10', 'max'), chatId: 'c2' } })
    await store.load()
    store.show('c2')
    store.hide('c2')
    expect(arrived).toEqual(['c2'])
  })

  it('takes an updated card (same id) in place without counting it again', async () => {
    const store = await started()
    const card = message('2', 'lena', { kind: 'invite', body: '', data: { lobbyId: 'l1', inviteId: 'i1' } })
    store.receive({ type: 'chat.message', message: card })
    const joined = { ...card, data: { ...card.data, joinedAt: new Date().toISOString() } }
    expect(store.receive({ type: 'chat.message', message: joined })).toBeNull()
    expect(store.chat('c1')?.unread).toBe(1)
    expect(thread(store).messages.find(m => m.id === '2')?.data?.joinedAt).toBeDefined()
  })

  it('does not count or toast my own line from another tab', async () => {
    const store = await started()
    expect(store.receive({ type: 'chat.message', message: message('2', 'ann') })).toBeNull()
    expect(store.unread).toBe(0)
  })

  it('shows typing for a while, Seen from the friend, and a removed line', async () => {
    const store = await started()
    vi.useFakeTimers()
    store.receive({ type: 'chat.typing', chatId: 'c1', user: user('lena') })
    expect(store.typingIn('c1')).toBe('lena')
    vi.advanceTimersByTime(5000)
    expect(store.typingIn('c1')).toBeNull()
    vi.useRealTimers()
    store.receive({ type: 'chat.read', chatId: 'c1', userId: 'lena', messageId: '1' })
    expect(store.chat('c1')?.peerReadId).toBe('1')
    store.receive({ type: 'chat.removed', chatId: 'c1', messageId: '1' })
    expect(thread(store).messages[0]).toMatchObject({ removed: true, body: '' })
  })

  it('leaves a muted chat out of the badge', async () => {
    const store = await started()
    store.receive({ type: 'chat.message', message: message('2', 'lena') })
    await store.mute('c1', true)
    expect(store.unread).toBe(0)
  })
})

describe('a group you leave', () => {
  it('comes back when someone adds you again', async () => {
    const group: ChatSummary = {
      ...dm,
      id: 'g1',
      kind: 'group',
      title: 'Crew',
      peer: null,
      peerReadId: null,
      members: [user('ann'), user('max')],
    }
    let inGroup = false
    const handle = routes.handle
    routes.handle = (method, path, o) =>
      method === 'GET' && path === '/api/chat' ? Promise.resolve(ok({ chats: inGroup ? [dm, group] : [dm] })) : handle(method, path, o)
    const store = new ChatStore()
    await store.start('ann')
    const added = (id: string) =>
      message(id, 'max', { chatId: 'g1', kind: 'system', sender: undefined, data: { event: 'added', name: 'ann', byName: 'max' } })

    inGroup = true
    store.receive({ type: 'chat.message', message: added('20') })
    await vi.waitFor(() => expect(store.chat('g1')).toBeDefined())
    inGroup = false
    expect(await store.leaveGroup('g1')).toBe(true)
    expect(store.chat('g1')).toBeUndefined()

    inGroup = true
    store.receive({ type: 'chat.message', message: added('21') })
    await vi.waitFor(() => expect(store.chat('g1')).toBeDefined())
  })
})
