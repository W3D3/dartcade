import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { readable } from 'svelte/store'
import type { Lobby } from '$lib/api/lobby-ws'

const router = vi.hoisted(() => ({ query: null as unknown as ReturnType<typeof import('svelte/store').writable<string>> }))
vi.mock('svelte-spa-router', async () => {
  const { writable: w } = await import('svelte/store')
  router.query = w('')
  return { push: vi.fn(), replace: vi.fn(), location: w('/lobby'), querystring: router.query }
})
vi.mock('$lib/api', () => ({
  api: {
    GET: (path: string) =>
      Promise.resolve(
        path === '/api/chat/lobby/{lobbyId}'
          ? {
              data: {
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
              },
            }
          : { data: { messages: [], more: false } },
      ),
    POST: () => Promise.resolve({ response: { ok: true, status: 204 } }),
    PUT: () => Promise.resolve({ response: { ok: true, status: 204 } }),
  },
}))
vi.mock('$lib/lobby/sockets', () => ({ me: readable({ friends: { friends: [], incoming: [], outgoing: [] }, lobby: null, invites: [] }) }))
vi.mock('$lib/components/lobby/PopoverMenu.svelte', () => import('./fixtures/Empty.svelte'))

const { chat } = await import('$lib/chat/store.svelte')
const LobbySidePanel = (await import('$lib/components/lobby/LobbySidePanel.svelte')).default

const lobby = {
  id: 'l1',
  name: 'Friday darts',
  access: 'friends',
  people: [],
  activity: [],
  createdAt: new Date().toISOString(),
} as unknown as Lobby
const line = (id: string) => ({
  id,
  chatId: 'lc',
  kind: 'text' as const,
  body: 'hi',
  createdAt: new Date().toISOString(),
  removed: false,
  sender: { id: 'lena', name: 'lena', avatar: { kind: 'none' as const } },
})

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  document.body.innerHTML = ''
  chat.reset()
})

it('marks the lobby chat on screen only while its tab is open', async () => {
  chat.myId = 'chris'
  chat.chats = [await chat.openLobby('l1')].flatMap(c => (c ? [c] : []))
  router.query.set('')
  app = mount(LobbySidePanel, {
    target: document.body,
    props: { lobby, viewerId: 'chris', host: false, chatTab: true, oninvite: () => Promise.resolve(true), onaccess: () => {} },
  })
  flushSync()
  // Friends tab: no chat on screen, so a new line counts and would toast
  expect(chat.visible).toEqual([])
  expect(chat.receive({ type: 'chat.message', message: line('1') })).not.toBeNull()
  expect(chat.chat('lc')?.unread).toBe(1)

  router.query.set('panel=chat')
  flushSync()
  await vi.waitFor(() => expect(chat.visible).toEqual(['lc']))
  chat.receive({ type: 'chat.message', message: line('2') })
  await vi.waitFor(() => expect(chat.chat('lc')?.unread).toBe(0))

  router.query.set('panel=history')
  flushSync()
  expect(chat.visible).toEqual([])
})
