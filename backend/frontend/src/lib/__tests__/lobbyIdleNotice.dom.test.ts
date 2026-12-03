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

import LobbyIdleNotice from '$lib/components/LobbyIdleNotice.svelte'

const store = () => holder.store

describe('LobbyIdleNotice', () => {
  let app: ReturnType<typeof mount> | undefined
  afterEach(() => {
    if (app) void unmount(app)
    app = undefined
    store().set(null)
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
})
