import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'
import { readable } from 'svelte/store'
import type { ChatMessage, ChatSummary } from '$lib/api'

const user = (id: string) => ({ id, name: id, avatar: { kind: 'none' as const } })
const now = new Date()
const message = (id: string, from: string, body: string): ChatMessage => ({
  id,
  chatId: 'c1',
  kind: 'text',
  body,
  createdAt: new Date(now.getTime() - 60_000).toISOString(),
  removed: false,
  sender: user(from),
})
const summary = (extra: Partial<ChatSummary> = {}): ChatSummary => ({
  id: 'c1',
  kind: 'dm',
  title: 'lena',
  peer: user('lena'),
  lobbyId: null,
  gameId: null,
  last: null,
  unread: 0,
  muted: false,
  members: null,
  peerReadId: '2',
  canSend: true,
  ...extra,
})

const sent: unknown[] = []
const state = vi.hoisted(() => {
  const s: { summary: unknown; refuse: boolean; me: unknown; posts: { path: string; body: unknown }[] } = {
    summary: null,
    refuse: false,
    me: { friends: { friends: [], incoming: [], outgoing: [] }, lobby: null, invites: [] },
    posts: [],
  }
  return s
})
vi.mock('$lib/api', () => ({
  api: {
    GET: (path: string) =>
      Promise.resolve(
        path === '/api/chat'
          ? { data: { chats: [state.summary, { ...(state.summary as object), id: 'c2', title: 'max', peer: user('max') }] } }
          : path === '/api/chat/blocks'
            ? { data: { users: [] } }
            : { data: { messages: [message('1', 'lena', 'Rematch tomorrow?'), message('2', 'ann', 'Deal. Same time?')], more: false } },
      ),
    POST: (path: string, o: { body?: { clientId: string; text: string } }) => {
      state.posts.push({ path, body: o.body })
      if (path !== '/api/chat/{chatId}/messages') return Promise.resolve({ response: { ok: true, status: 204 } })
      sent.push(o.body)
      return Promise.resolve(
        state.refuse
          ? { error: { error: 'Slow down a little' }, response: { ok: false, status: 429 } }
          : { data: { ...message('3', 'ann', o.body?.text ?? ''), clientId: o.body?.clientId }, response: { ok: true, status: 201 } },
      )
    },
    PUT: () => Promise.resolve({ response: { ok: true, status: 204 } }),
    DELETE: () => Promise.resolve({ response: { ok: true, status: 204 } }),
  },
}))
vi.mock('$lib/lobby/sockets', () => ({ me: readable(state.me) }))
vi.mock('$lib/components/lobby/PopoverMenu.svelte', () => import('./fixtures/Empty.svelte'))

const { chat } = await import('$lib/chat/store.svelte')
const ChatThread = (await import('$lib/components/chat/ChatThread.svelte')).default
const ChatThreadSwitch = (await import('./fixtures/ChatThreadSwitch.svelte')).default

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  chat.reset()
  sent.length = 0
  state.refuse = false
  state.posts.length = 0
})

async function open(extra: Partial<ChatSummary> = {}) {
  state.summary = summary(extra)
  await chat.start('ann')
  app = mount(ChatThread, { target: document.body, props: { chatId: 'c1', now } })
  flushSync()
  await vi.waitFor(() => expect(document.body.textContent).toContain('Rematch tomorrow?'))
}
const box = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message lena"]')!
const type = (text: string) => {
  box().value = text
  box().dispatchEvent(new Event('input', { bubbles: true }))
}
const press = (key: string, shiftKey = false) => box().dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }))

describe('a DM thread', () => {
  it('shows both sides, Seen under my line the friend read, and the quick replies', async () => {
    await open()
    expect(document.querySelector('[role="log"]')?.getAttribute('aria-live')).toBe('polite')
    expect(document.body.textContent).toContain('· Seen')
    for (const r of ['On my way', 'Ready', 'Rematch?', 'Good game']) expect(document.body.textContent).toContain(r)
  })

  it('sends on Enter, not on Shift+Enter, and shows the line from the server', async () => {
    await open()
    type('first line')
    press('Enter', true)
    expect(sent).toEqual([])
    press('Enter')
    await tick()
    expect(sent).toMatchObject([{ text: 'first line' }])
    await vi.waitFor(() => expect(document.body.textContent).toContain('first line'))
    expect(box().value).toBe('')
  })

  it('keeps a refused line with why and a Retry', async () => {
    await open()
    state.refuse = true
    type('gg')
    press('Enter')
    await vi.waitFor(() => expect(document.body.textContent).toContain('Slow down a little'))
    state.refuse = false
    ;[...document.querySelectorAll('button')].find(b => b.textContent === 'Retry')?.click()
    await vi.waitFor(() => expect(document.body.textContent).not.toContain('Slow down a little'))
    expect(sent).toHaveLength(2)
  })

  it('shows the friend typing', async () => {
    await open()
    chat.receive({ type: 'chat.typing', chatId: 'c1', user: user('lena') })
    flushSync()
    expect(document.querySelector('[aria-label="lena is typing"]')).not.toBeNull()
  })

  it('says why when you may only read', async () => {
    await open({ canSend: false })
    expect(document.querySelector('textarea')).toBeNull()
    expect(document.body.textContent).toContain("You can't message lena right now")
  })

  it('marks only the chat on screen as visible when you pick another one', async () => {
    state.summary = summary()
    await chat.start('ann')
    app = mount(ChatThreadSwitch, { target: document.body })
    flushSync()
    await vi.waitFor(() => expect(document.body.textContent).toContain('Rematch tomorrow?'))
    expect(chat.visible).toEqual(['c1'])
    document.querySelector<HTMLButtonElement>('button')?.click()
    flushSync()
    expect(chat.visible).toEqual(['c2'])
    await vi.waitFor(() => expect(document.querySelector('textarea[aria-label="Message max"]')).not.toBeNull())
    // A line in the chat you left counts and toasts; one in the chat on screen doesn't
    const line = (id: string, chatId: string) => ({ ...message(id, 'lena', 'hey'), chatId })
    expect(chat.receive({ type: 'chat.message', message: line('10', 'c1') })).not.toBeNull()
    expect(chat.chat('c1')?.unread).toBe(1)
    chat.receive({ type: 'chat.message', message: line('11', 'c2') })
    expect(chat.chat('c2')?.unread).toBe(0)
  })
})

describe('a group thread', () => {
  const group = { kind: 'group' as const, title: 'Tuesday crew', peer: null, peerReadId: null, members: ['max', 'ann', 'lena'].map(user) }
  const groupBox = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message Tuesday crew"]')

  it('shows who is in it, the sender over their lines, and the group replies', async () => {
    await open(group)
    expect(document.body.textContent).toContain('3 members · max, lena and you')
    expect(document.querySelector('span.font-semibold.text-text-muted')?.textContent).toBe('lena')
    expect(document.body.textContent).not.toContain('· Seen')
    for (const r of ['In', 'Out', 'Running late'])
      expect([...document.querySelectorAll('button')].some(b => b.textContent === r)).toBe(true)
    expect(groupBox()).not.toBeNull()
  })

  it('opens Members with everyone in it', async () => {
    await open(group)
    document.querySelector<HTMLButtonElement>('button[aria-label="Members"]')?.click()
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')?.textContent).toContain('ann (you)'))
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Add friends')
  })

  it('invites every member who is your friend to your lobby with one tap', async () => {
    const friend = (id: string) => ({
      ...user(id),
      friendsSince: now.toISOString(),
      status: { kind: 'online' },
      inYourLobby: false,
      invited: false,
    })
    const me = state.me as { friends: { friends: unknown[] }; lobby: unknown }
    me.friends.friends = [friend('max'), friend('lena')]
    me.lobby = { id: 'l1' }
    try {
      await open(group)
      document.querySelector<HTMLButtonElement>('button[aria-label="Invite the group to your lobby"]')?.click()
      await vi.waitFor(() => expect(state.posts.filter(p => p.path === '/api/lobbies/{id}/invites')).toHaveLength(2))
      expect(state.posts.map(p => p.body)).toEqual(expect.arrayContaining([{ userId: 'max' }, { userId: 'lena' }]))
    } finally {
      me.friends.friends = []
      me.lobby = null
    }
  })
})
