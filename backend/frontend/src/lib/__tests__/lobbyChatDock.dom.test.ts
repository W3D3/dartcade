import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'
import type { ChatMessage } from '$lib/api'
import type { Lobby } from '$lib/api/lobby-ws'

const user = (id: string) => ({ id, name: id, avatar: { kind: 'none' as const } })
const line = (id: string, from: string, body: string): ChatMessage => ({
  id,
  chatId: 'lc',
  kind: 'text',
  body,
  createdAt: new Date(2026, 11, 8, 20, Number(id)).toISOString(),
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

vi.mock('$lib/api', () => ({
  api: {
    GET: (path: string) =>
      Promise.resolve(
        path === '/api/chat/lobby/{lobbyId}' ? { data: room } : { data: { messages: [line('1', 'lena', 'evening all')], more: false } },
      ),
    POST: () => Promise.resolve({ response: { ok: true, status: 204 } }),
    PUT: () => Promise.resolve({ response: { ok: true, status: 204 } }),
  },
}))
vi.mock('$lib/components/lobby/PopoverMenu.svelte', () => import('./fixtures/Empty.svelte'))

const { chat } = await import('$lib/chat/store.svelte')
const LobbyChatDock = (await import('$lib/components/lobby/LobbyChatDock.svelte')).default

const lobby = { id: 'l1', people: [], activity: [] } as unknown as Lobby
const bubble = () => document.querySelector<HTMLButtonElement>('button[aria-expanded]')!
const panel = () => document.querySelector('section[aria-label="Lobby chat"]')

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  document.body.innerHTML = ''
  chat.reset()
  location.hash = ''
})

async function mountDock() {
  chat.myId = 'chris'
  app = mount(LobbyChatDock, { target: document.body, props: { lobby, viewerId: 'chris' } })
  flushSync()
  await vi.waitFor(() => expect(chat.chat('lc')).toBeDefined())
}

it('starts closed with the unread count on its button, and opens on a click', async () => {
  await mountDock()
  expect(panel()).toBeNull()
  expect(chat.visible).toEqual([])
  chat.receive({ type: 'chat.message', message: line('2', 'lena', 'ready when you are') })
  flushSync()
  expect(bubble().getAttribute('aria-label')).toBe('Show lobby chat, 1 unread')
  expect(bubble().textContent).toContain('1')

  bubble().click()
  await vi.waitFor(() => expect(panel()?.textContent).toContain('evening all'))
  expect(bubble().getAttribute('aria-expanded')).toBe('true')
  expect(bubble().textContent).not.toContain('1')
  expect(chat.visible).toEqual(['lc'])
})

it('opens from a chat toast link, and Escape or Hide folds it back to the focused button', async () => {
  location.hash = '#/lobby?panel=chat'
  await mountDock()
  await vi.waitFor(() => expect(panel()).not.toBeNull())

  panel()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await tick()
  await tick()
  expect(panel()).toBeNull()
  expect(document.activeElement).toBe(bubble())

  bubble().click()
  await vi.waitFor(() => expect(panel()).not.toBeNull())
  document.querySelector<HTMLButtonElement>('button[aria-label="Hide lobby chat"]')!.click()
  await tick()
  await tick()
  expect(panel()).toBeNull()
  expect(chat.visible).toEqual([])
})
