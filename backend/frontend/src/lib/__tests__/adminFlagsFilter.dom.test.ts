import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { readable, writable } from 'svelte/store'

const nav = vi.hoisted(() => ({ replace: vi.fn() }))
vi.mock('svelte-spa-router', async () => {
  const { readable: r } = await import('svelte/store')
  return { push: vi.fn(), replace: nav.replace, querystring: r('group=chat&sub=friends&flag=nope'), location: r('/admin/flags') }
})
vi.mock('$lib/auth', () => ({ currentUser: writable({ id: 'a', isAdmin: true }) }))
vi.mock('$lib/flags', () => ({ refreshFlags: vi.fn(), flag: () => readable(false) }))
const row = (key: string) => ({
  key,
  kind: 'boolean',
  description: key,
  default: { rule: 'admins', envOn: false },
  override: null,
  value: false,
})
vi.mock('$lib/admin/flags', async importOriginal => ({
  ...(await importOriginal<typeof import('$lib/admin/flags')>()),
  listFlags: () =>
    Promise.resolve({
      flags: ['gamemode.killer.enabled', 'gamemode.cricket.enabled', 'chat.friends.enabled', 'chat.ingame.enabled', 'lights.enabled'].map(
        row,
      ),
      stale: [],
    }),
}))
vi.mock('$lib/components/Layout.svelte', () => import('./fixtures/Children.svelte'))
vi.mock('$lib/components/PageMain.svelte', () => import('./fixtures/Children.svelte'))
vi.mock('$lib/components/PageHeader.svelte', () => import('./fixtures/Nothing.svelte'))
vi.mock('$lib/components/ui/data-table/index.js', async () => ({ DataTable: (await import('./fixtures/Nothing.svelte')).default }))

const AdminFlags = (await import('../../routes/AdminFlags.svelte')).default

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  nav.replace.mockClear()
})

const labels = (group: string) =>
  [...document.querySelectorAll(`[aria-label^="${group}"] button`)].map(b => b.textContent.replace(/\s+/g, ' ').trim())
const settle = async () => {
  await new Promise(r => setTimeout(r, 0))
  flushSync()
}

it('shows sub filters only for the chosen feature, from the URL, and keeps the URL in step', async () => {
  app = mount(AdminFlags, { target: document.body })
  await settle()
  expect(labels('Filter by feature')).toEqual(['All', 'chat 2', 'gamemode 2', 'lights 1'])
  // ?group=chat&sub=friends came from the address
  expect(labels('Filter chat')).toEqual(['All chat', 'friends 1', 'ingame 1'])
  expect(document.querySelector('[aria-label^="Filter chat"] [aria-pressed="true"]')!.textContent).toContain('friends')

  const top = (name: string) =>
    [...document.querySelectorAll('[aria-label="Filter by feature"] button')].find(b => b.textContent.includes(name)) as HTMLElement
  top('gamemode').click()
  await settle()
  expect(labels('Filter chat')).toEqual([])
  expect(labels('Filter gamemode')).toEqual(['All gamemode', 'cricket 1', 'killer 1'])
  expect(nav.replace).toHaveBeenLastCalledWith('/admin/flags?group=gamemode')

  top('lights').click()
  await settle()
  expect(document.querySelectorAll('[aria-label^="Filter lights"]').length).toBe(0)
  expect(nav.replace).toHaveBeenLastCalledWith('/admin/flags?group=lights')

  top('All').click()
  await settle()
  expect(nav.replace).toHaveBeenLastCalledWith('/admin/flags')
})
