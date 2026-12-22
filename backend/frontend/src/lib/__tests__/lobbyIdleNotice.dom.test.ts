import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import type { Writable } from 'svelte/store'

type Msg = { type: 'lobby.idleClosed'; minutes: number } | null

const { holder } = vi.hoisted(() => ({ holder: {} as { store: Writable<Msg> } }))
vi.mock('$lib/lobby/sockets', async () => {
  const { writable } = await import('svelte/store')
  holder.store = writable<Msg>(null)
  return { me: { idleClosed: holder.store } }
})

import { dismissedIdle, lobbyClosedNotice } from '$lib/lobby/closedNotice'
import LobbyIdleNotice from '$lib/components/LobbyIdleNotice.svelte'

const store = () => holder.store

describe('LobbyIdleNotice', () => {
  let app: ReturnType<typeof mount> | undefined
  afterEach(() => {
    if (app) void unmount(app)
    app = undefined
    store().set(null)
    lobbyClosedNotice.set(null)
    dismissedIdle.set(null)
    document.body.innerHTML = ''
  })

  it('goes away when its X is clicked', () => {
    store().set({ type: 'lobby.idleClosed', minutes: 10 })
    app = mount(LobbyIdleNotice, { target: document.body })
    expect(document.body.textContent).toContain('Your lobby closed after 10 minutes')
    document.querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')!.click()
    flushSync()
    expect(document.body.textContent).not.toContain('Your lobby closed')
  })

  it('shows again for a newer message', () => {
    store().set({ type: 'lobby.idleClosed', minutes: 10 })
    app = mount(LobbyIdleNotice, { target: document.body })
    document.querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')!.click()
    flushSync()
    store().set({ type: 'lobby.idleClosed', minutes: 15 })
    flushSync()
    expect(document.body.textContent).toContain('15 minutes')
  })

  it('shows the notice left by a closed lobby page', () => {
    lobbyClosedNotice.set('This lobby is closed.')
    app = mount(LobbyIdleNotice, { target: document.body })
    expect(document.body.textContent).toContain('This lobby is closed.')
  })

  it('leaves the idle words alone when both arrive', () => {
    lobbyClosedNotice.set('The lobby was closed.')
    store().set({ type: 'lobby.idleClosed', minutes: 10 })
    app = mount(LobbyIdleNotice, { target: document.body })
    expect(document.body.textContent).toContain('Your lobby closed after 10 minutes without activity.')
    expect(document.body.textContent).not.toContain('The lobby was closed.')
  })

  it('stays dismissed when the page, and so the component, is mounted again', () => {
    store().set({ type: 'lobby.idleClosed', minutes: 10 })
    app = mount(LobbyIdleNotice, { target: document.body })
    document.querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')!.click()
    flushSync()
    for (let i = 0; i < 3; i++) {
      void unmount(app)
      app = mount(LobbyIdleNotice, { target: document.body })
      flushSync()
      expect(document.body.textContent).not.toContain('Your lobby closed')
    }
  })

  it('shows a different closure after one was dismissed', () => {
    store().set({ type: 'lobby.idleClosed', minutes: 10 })
    app = mount(LobbyIdleNotice, { target: document.body })
    document.querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')!.click()
    flushSync()
    void unmount(app)
    store().set({ type: 'lobby.idleClosed', minutes: 10 })
    app = mount(LobbyIdleNotice, { target: document.body })
    expect(document.body.textContent).toContain('Your lobby closed')
  })

  it('shows a later closed-lobby notice after an idle one was dismissed', () => {
    store().set({ type: 'lobby.idleClosed', minutes: 10 })
    app = mount(LobbyIdleNotice, { target: document.body })
    document.querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')!.click()
    flushSync()
    lobbyClosedNotice.set('The lobby was closed.')
    flushSync()
    expect(document.body.textContent).toContain('The lobby was closed.')
  })
})
