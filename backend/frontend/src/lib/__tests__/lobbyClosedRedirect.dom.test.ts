import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mount, unmount } from 'svelte'
import { get, writable } from 'svelte/store'
import type { Lobby } from '$lib/api/lobby-ws'
import type { LobbyEnd } from '$lib/lobby/sockets'
import { lobbyClosedNotice } from '$lib/lobby/closedNotice'

const h = vi.hoisted((): { replace: ReturnType<typeof vi.fn>; lobby: unknown; ended: unknown } => ({
  replace: vi.fn(),
  lobby: null,
  ended: null,
}))
vi.mock('svelte-spa-router', () => ({
  push: vi.fn(),
  replace: h.replace,
  querystring: { subscribe: (f: (v: string) => void) => (f(''), () => {}) },
}))
vi.mock('$lib/components/Layout.svelte', () => import('./fixtures/Children.svelte'))
vi.mock('$lib/api', () => ({
  api: {
    GET: (p: string) =>
      Promise.resolve(
        p === '/api/lobbies/current'
          ? { data: { id: 'l1' }, response: new Response(null) }
          : { data: { boards: [] }, response: new Response(null) },
      ),
  },
}))
vi.mock('$lib/lobby/sockets', async importOriginal => {
  const { writable: w } = await import('svelte/store')
  h.lobby = w<Lobby | null>(null)
  h.ended = w<LobbyEnd | null>(null)
  return {
    ...(await importOriginal<typeof import('$lib/lobby/sockets')>()),
    createLobbyStore: () => ({ lobby: h.lobby, ended: h.ended, destroy: () => {} }),
  }
})

const Lobby = (await import('../../routes/Lobby.svelte')).default
const ended = () => h.ended as ReturnType<typeof writable<LobbyEnd | null>>
const settle = () => new Promise(r => setTimeout(r, 10))

let app: ReturnType<typeof mount> | undefined
beforeEach(() => {
  h.replace.mockClear()
  ended().set(null)
  lobbyClosedNotice.set(null)
})
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

it('goes Home with a notice when the lobby closes', async () => {
  app = mount(Lobby, { target: document.body })
  await settle()
  ended().set('closed')
  await settle()
  expect(h.replace).toHaveBeenCalledWith('/')
  expect(get(lobbyClosedNotice)).toBe('This lobby is closed.')
})

it('does not leave for the other ending, being removed', async () => {
  app = mount(Lobby, { target: document.body })
  await settle()
  ended().set('left')
  await settle()
  expect(h.replace).not.toHaveBeenCalled()
  expect(get(lobbyClosedNotice)).toBeNull()
})
