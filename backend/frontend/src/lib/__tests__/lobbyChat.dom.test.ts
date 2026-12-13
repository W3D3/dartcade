import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'
import type { ChatMessage } from '$lib/api'
import type { Lobby } from '$lib/api/lobby-ws'

const user = (id: string) => ({ id, name: id, avatar: { kind: 'none' as const } })
const t = (m: number) => new Date(2026, 11, 8, 20, m).toISOString()
const line = (id: string, from: string, body: string, m: number): ChatMessage => ({
  id,
  chatId: 'lc',
  kind: 'text',
  body,
  createdAt: t(m),
  removed: false,
  sender: user(from),
})
const room = {
  id: 'lc',
  kind: 'lobby',
  title: 'Friday darts',
  peer: null,
  lobbyId: 'l1',
  gameId: null,
  last: null,
  unread: 0,
  muted: false,
  members: null,
  peerReadId: null,
  canSend: true,
}

const calls = vi.hoisted(() => ({ list: [] as { method: string; path: string; body?: unknown }[] }))
vi.mock('$lib/api', () => ({
  api: {
    GET: (path: string) =>
      Promise.resolve(
        path === '/api/chat/lobby/{lobbyId}'
          ? { data: room }
          : {
              data: { messages: [line('1', 'lena', 'Can we do first to 3 tonight?', 41), line('2', 'chris', 'No rush', 43)], more: false },
            },
      ),
    POST: (path: string, o: { body?: unknown }) => {
      calls.list.push({ method: 'POST', path, body: o.body })
      return Promise.resolve({ response: { ok: true, status: 204 } })
    },
    PUT: (path: string, o: { body?: unknown }) => {
      calls.list.push({ method: 'PUT', path, body: o.body })
      return Promise.resolve({ response: { ok: true, status: 204 } })
    },
  },
}))
vi.mock('$lib/components/lobby/PopoverMenu.svelte', () => import('./fixtures/Empty.svelte'))

const { chat } = await import('$lib/chat/store.svelte')
const LobbyChat = (await import('$lib/components/lobby/LobbyChat.svelte')).default

const person = (userId: string | null, name: string) => ({ id: `p-${name}`, userId, name })
const act = (id: string, kind: string, m: number, name: string) => ({
  id,
  at: t(m),
  kind,
  actorUserId: name,
  actorName: name,
  data: { name },
})
const lobby = {
  id: 'l1',
  people: [person('chris', 'chris'), person('lena', 'lena'), person(null, 'Guest 1')],
  activity: [act('a3', 'ready', 44, 'lena'), act('a2', 'joined', 40, 'lena'), act('a1', 'opened', 35, 'chris')],
} as unknown as Lobby

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  document.body.innerHTML = ''
  chat.reset()
  calls.list = []
})

async function open() {
  chat.myId = 'chris'
  app = mount(LobbyChat, { target: document.body, props: { lobby, viewerId: 'chris' } })
  flushSync()
  await vi.waitFor(() => expect(document.body.textContent).toContain('No rush'))
}

it('shows the people with an account, and the history between the lines in time order', async () => {
  await open()
  expect(document.body.textContent).toContain('2 people · everyone in the lobby')
  const log = document.querySelector('[role="log"]')?.textContent ?? ''
  const order = ['opened the lobby', 'lena joined', 'Can we do first to 3 tonight?', 'No rush', 'lena is ready'].map(s => log.indexOf(s))
  expect(order.every(i => i >= 0)).toBe(true)
  expect([...order].sort((a, b) => a - b)).toEqual(order)
  expect(chat.visible).toEqual(['lc'])
})

it('mutes the lobby chat and sends a quick reply', async () => {
  await open()
  document.querySelector<HTMLButtonElement>('button[aria-label="Mute lobby chat"]')?.click()
  await tick()
  expect(calls.list).toContainEqual({ method: 'PUT', path: '/api/chat/{chatId}/mute', body: { muted: true } })
  expect(document.querySelector('button[aria-label="Unmute lobby chat"]')).not.toBeNull()
  ;[...document.querySelectorAll('button')].find(b => b.textContent === 'Let’s go')?.click()
  await tick()
  expect(calls.list.find(c => c.path === '/api/chat/{chatId}/messages')?.body).toMatchObject({ text: 'Let’s go' })
})
