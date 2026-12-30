// Board sharing on the Boards page: the owner's Shared with card lists, adds and removes friends
// (the friend's side is sharedBoardPanel.dom.test.ts).
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'
import type { Board } from '$lib/api'

const friend = (id: string) => ({
  id,
  name: id,
  avatar: { kind: 'none' as const },
  friendsSince: new Date().toISOString(),
  status: { kind: 'online' },
  inYourLobby: false,
  invited: false,
})

const state = vi.hoisted(() => ({
  shares: [] as { userId: string; name: string; sharedAt: string }[],
  calls: [] as string[],
}))
vi.mock('$lib/api', () => ({
  api: {
    GET: () => Promise.resolve({ data: { shares: state.shares } }),
    PUT: (path: string, o: { params: { path: { id: string; userId: string } } }) => {
      state.calls.push(`PUT ${o.params.path.id} ${o.params.path.userId}`)
      state.shares.push({ userId: o.params.path.userId, name: o.params.path.userId, sharedAt: '' })
      return Promise.resolve({ response: { ok: true } })
    },
    DELETE: (path: string, o: { params: { path: { id: string; userId: string } } }) => {
      state.calls.push(`DELETE ${o.params.path.id} ${o.params.path.userId}`)
      state.shares = state.shares.filter(s => s.userId !== o.params.path.userId)
      return Promise.resolve({ response: { ok: true } })
    },
  },
}))
vi.mock('$lib/lobby/sockets', async () => {
  const { writable } = await import('svelte/store')
  // ProfilePopover's profiles follow `me.xp`
  const me = Object.assign(writable({ friends: { friends: [friend('lena'), friend('max')], incoming: [], outgoing: [] } }), {
    xp: writable(null),
  })
  return { me }
})
vi.mock('$lib/auth', async () => {
  const { writable } = await import('svelte/store')
  return { currentUser: writable({ id: 'max' }) }
})

const SharingCard = (await import('$lib/components/boards/SharingCard.svelte')).default

let app: ReturnType<typeof mount> | undefined
beforeEach(() => {
  state.shares = [{ userId: 'lena', name: 'lena', sharedAt: '' }]
  state.calls = []
})
afterEach(() => {
  if (app) void unmount(app)
  document.body.innerHTML = ''
})

async function settle() {
  for (let i = 0; i < 5; i++) await tick()
  flushSync()
}
const rows = (label: string) => [...document.querySelectorAll(`[aria-label="${label}"] li`)].map(li => li.textContent.trim())

it('lists who has access, stops sharing with one and shares with another friend', async () => {
  app = mount(SharingCard, { target: document.body, props: { board: { id: 'garage', name: 'Garage' } as Board } })
  await settle()
  expect(rows('Friends with access')).toEqual([expect.stringContaining('@lena')])

  document.querySelector<HTMLElement>('[aria-label="Stop sharing with lena"]')!.click()
  await settle()
  expect(state.calls).toEqual(['DELETE garage lena'])
  expect(document.querySelector('[aria-label="Friends with access"]')).toBeNull()

  const input = document.querySelector<HTMLInputElement>('input[aria-label="Share with a friend"]')!
  input.focus()
  input.click()
  await settle()
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(o => o.textContent.includes('max'))!
  option.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
  option.click()
  await settle()
  expect(state.calls).toEqual(['DELETE garage lena', 'PUT garage max'])
  expect(rows('Friends with access')).toEqual([expect.stringContaining('@max')])
})
