import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { writable } from 'svelte/store'
import type { AdminBridge, AdminBridges } from '$lib/admin/bridges'

const nav = vi.hoisted(() => ({ replace: vi.fn(), query: 'os=linux%2Farm64' }))
vi.mock('svelte-spa-router', async () => {
  const { readable } = await import('svelte/store')
  return { push: vi.fn(), replace: nav.replace, querystring: readable(nav.query), location: readable('/admin/bridges') }
})
vi.mock('$lib/auth', () => ({ currentUser: writable({ id: 'a', isAdmin: true }) }))
const load = vi.hoisted(() => ({ data: null as AdminBridges | null }))
vi.mock('$lib/admin/bridges', async importOriginal => ({
  ...(await importOriginal<typeof import('$lib/admin/bridges')>()),
  loadBridges: () => Promise.resolve(load.data),
}))
vi.mock('$lib/components/Layout.svelte', () => import('./fixtures/Children.svelte'))
vi.mock('$lib/components/PageMain.svelte', () => import('./fixtures/Children.svelte'))
vi.mock('$lib/components/PageHeader.svelte', () => import('./fixtures/Nothing.svelte'))

const AdminBridgesPage = (await import('../../routes/AdminBridges.svelte')).default

const bridge = (id: string, over: Partial<AdminBridge> = {}): AdminBridge => ({
  id,
  name: id,
  owner: { id: 'u1', name: 'Lena' },
  createdAt: '2026-10-01T10:00:00Z',
  online: false,
  seenAt: '2026-12-20T10:00:00Z',
  version: '0.21.0',
  update: null,
  os: 'linux',
  arch: 'arm64',
  runMode: 'service',
  container: false,
  source: 'board-manager',
  bmVersion: '0.27.4',
  bmFlavour: 'headless',
  channel: 'stable',
  level: 4,
  clockSkewS: null,
  camera: null,
  updatable: false,
  updateStatus: null,
  diagnostics: null,
  diagnosticsAt: null,
  ...over,
})

const FULL: AdminBridges = {
  latest: '0.21.0',
  totals: { total: 3, online: 1, stale: 1, onLatest: 2, early: 0, cameras: 1 },
  versions: [
    { key: '0.21.0', count: 2, state: 'latest' },
    { key: '0.19.0', count: 1, state: 'outdated' },
  ],
  os: [
    { key: 'linux/arm64', count: 2 },
    { key: 'windows/amd64', count: 1 },
  ],
  sources: [
    { key: 'board-manager', count: 2 },
    { key: 'cameras', count: 1 },
  ],
  bmVersions: [{ key: '0.27.4', count: 2 }],
  levels: [{ key: '4', count: 3 }],
  channels: [{ key: 'stable', count: 3 }],
  lastSeen: [
    { key: 'online', count: 1 },
    { key: 'week', count: 1 },
    { key: 'never', count: 1 },
  ],
  onlineHourly: [
    { at: '2026-12-22T10:00:00Z', bridges: 1 },
    { at: '2026-12-22T11:00:00Z', bridges: 2 },
  ],
  bridges: [
    bridge('Garage', { online: true, source: 'cameras', camera: 'moved' }),
    bridge('Pub', { os: 'windows', arch: 'amd64', version: '0.19.0', update: '0.21.0' }),
    bridge('Cellar'),
  ],
}

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  nav.replace.mockClear()
})
const settle = async () => {
  await new Promise(r => setTimeout(r, 0))
  flushSync()
}
const text = (el: Element | null) => el?.textContent.replace(/\s+/g, ' ').trim() ?? ''

it('shows the totals and the charts, and filters the table from the address', async () => {
  load.data = FULL
  app = mount(AdminBridgesPage, { target: document.body })
  await settle()
  const kpis = text(document.querySelector('[data-testid="bridge-kpis"]'))
  expect(kpis).toContain('Bridges 3')
  expect(kpis).toContain('Online now 1')
  expect(kpis).toContain('On the latest 2')
  expect(document.querySelectorAll('[aria-label="Bridges per version"] li')).toHaveLength(2)
  expect(text(document.querySelector('[aria-label="Bridges per OS"]'))).toContain('Linux ARM64 2 67%')
  // ?os=linux/arm64 came from the address: the Windows bridge is left out
  expect(text(document.querySelector('[data-testid="bridge-count"]'))).toBe('2 of 3')
  expect(document.body.textContent).toContain('Camera moved')
})

it('filters by a version picked on its bar and keeps the address in step', async () => {
  load.data = FULL
  app = mount(AdminBridgesPage, { target: document.body })
  await settle()
  const bar = document.querySelector<HTMLButtonElement>('[aria-label="0.19.0: 1"]')!
  bar.click()
  await settle()
  expect(nav.replace).toHaveBeenLastCalledWith('/admin/bridges?version=0.19.0&os=linux%2Farm64')
  // the outdated Windows bridge is also filtered out by the OS: nothing matches both
  expect(text(document.querySelector('[data-testid="bridge-count"]'))).toBe('0 of 3')
  expect(document.body.textContent).toContain('No bridge matches these filters.')
  expect(bar.getAttribute('aria-pressed')).toBe('true')
})

it('says so when no board has been paired', async () => {
  load.data = {
    ...FULL,
    latest: null,
    totals: { total: 0, online: 0, stale: 0, onLatest: null, early: 0, cameras: 0 },
    versions: [],
    os: [],
    sources: [],
    bmVersions: [],
    levels: [],
    channels: [],
    lastSeen: [],
    onlineHourly: [],
    bridges: [],
  }
  app = mount(AdminBridgesPage, { target: document.body })
  await settle()
  expect(text(document.querySelector('[data-testid="bridge-kpis"]'))).toContain('On the latest —')
  expect(document.body.textContent).toContain('No board has been paired yet.')
})
