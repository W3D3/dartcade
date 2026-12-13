import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'
import type { ChatMessage } from '$lib/api'

const room = {
  id: 'gc',
  kind: 'game',
  title: 'X01',
  peer: null,
  lobbyId: null,
  gameId: 's1',
  last: null,
  unread: 0,
  muted: false,
  members: null,
  peerReadId: null,
  canSend: true,
}
const state = vi.hoisted(() => {
  const s: { inChat: boolean; sent: unknown[] } = { inChat: true, sent: [] }
  return s
})
vi.mock('$lib/api', () => ({
  api: {
    GET: (path: string) =>
      Promise.resolve(
        path === '/api/chat/game/{sessionId}'
          ? state.inChat
            ? { data: room }
            : { response: { status: 404 } }
          : { data: { messages: [], more: false } },
      ),
    POST: (path: string, o: { body?: unknown }) => {
      if (path === '/api/chat/{chatId}/messages') state.sent.push(o.body)
      return Promise.resolve({ response: { ok: true, status: 204 } })
    },
    PUT: () => Promise.resolve({ response: { ok: true, status: 204 } }),
  },
}))
const pushes = vi.hoisted(() => ({ store: null as unknown as import('svelte/store').Writable<unknown> }))
vi.mock('$lib/lobby/sockets', async () => {
  const { writable } = await import('svelte/store')
  pushes.store = writable(null)
  return { me: { chat: pushes.store } }
})

const { chat } = await import('$lib/chat/store.svelte')
const MatchChat = (await import('$lib/components/match/MatchChat.svelte')).default

const line = (id: string, body: string): ChatMessage => ({
  id,
  chatId: 'gc',
  kind: 'text',
  body,
  createdAt: new Date().toISOString(),
  removed: false,
  sender: { id: 'lena', name: 'Lena', avatar: { kind: 'none' } },
})
// What ChatHost does with a push: the store first, then everyone listening on /ws/me
function arrive(m: ChatMessage) {
  const push = { type: 'chat.message' as const, message: m }
  chat.receive(push)
  pushes.store.set(push)
  flushSync()
}

let app: ReturnType<typeof mount> | undefined
beforeEach(() => {
  state.inChat = true
  state.sent = []
  chat.myId = 'ann'
})
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  chat.reset()
  vi.useRealTimers()
})

async function open(compact = false) {
  app = mount(MatchChat, { target: document.body, props: { sessionId: 's1', players: 4, compact } })
  flushSync()
  await vi.waitFor(() => expect(document.querySelector('button[title="Chat"]')).not.toBeNull())
}
const button = () => document.querySelector<HTMLButtonElement>('button[title="Chat"]')!

it('shows nothing when the game has no chat for you', async () => {
  state.inChat = false
  app = mount(MatchChat, { target: document.body, props: { sessionId: 's1', players: 4 } })
  await tick()
  await tick()
  expect(document.querySelector('button[title="Chat"]')).toBeNull()
})

it('is closed by default: a new line counts, peeks under the header, and nothing is marked on screen', async () => {
  await open()
  expect(button().getAttribute('aria-expanded')).toBe('false')
  arrive(line('1', 'that 140 though'))
  expect(chat.visible).toEqual([])
  expect(button().getAttribute('aria-label')).toBe('Match chat: 1 new')
  expect(document.querySelector('[role="status"]')?.textContent).toContain('that 140 though')
})

it('opens on screen with the reactions, sends one, and closes itself after 10 s without typing', async () => {
  await open()
  vi.useFakeTimers()
  button().click()
  flushSync()
  expect(document.querySelector('[role="dialog"][aria-label="Match chat"]')).not.toBeNull()
  expect(chat.visible).toEqual(['gc'])
  ;[...document.querySelectorAll('button')].find(b => b.textContent === 'Nice shot!')?.click()
  await vi.advanceTimersByTimeAsync(0)
  expect(state.sent).toMatchObject([{ text: 'Nice shot!' }])
  await vi.advanceTimersByTimeAsync(10_000)
  flushSync()
  expect(document.querySelector('[role="dialog"]')).toBeNull()
  expect(chat.visible).toEqual([])
})

it('on a phone a new line is a strip with two reactions and Reply…, which opens the chat', async () => {
  await open(true)
  arrive(line('1', 'that 140 though'))
  const strip = document.querySelector('[role="status"]')
  expect(strip?.textContent).toContain('Lena')
  expect([...(strip?.querySelectorAll('button') ?? [])].map(b => b.textContent.trim())).toEqual(['', 'Nice shot!', 'Unlucky', 'Reply…'])
  ;[...(strip?.querySelectorAll('button') ?? [])].find(b => b.textContent === 'Reply…')?.click()
  flushSync()
  expect(document.querySelector('[role="dialog"][aria-label="Match chat"]')).not.toBeNull()
})

it('never reaches the Chats badge, and goes with the match screen (the game ended)', async () => {
  await open()
  arrive(line('1', 'that 140 though'))
  expect(chat.chat('gc')?.unread).toBe(1)
  expect(chat.unread).toBe(0)
  expect(chat.chats).toEqual([])
  if (app) void unmount(app)
  app = undefined
  flushSync()
  expect(chat.chat('gc')).toBeUndefined()
})
