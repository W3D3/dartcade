import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { readable, writable } from 'svelte/store'

vi.mock('svelte-spa-router', () => ({ push: vi.fn() }))
vi.mock('$lib/auth', () => ({ currentUser: writable({ id: 'u1', avatar: { kind: 'none' }, pictures: [] }) }))
vi.mock('$lib/flags', () => ({ flag: () => readable(true) }))
vi.mock('$lib/bans', () => ({ fetchBan: vi.fn() }))
vi.mock('$lib/achievements/store', () => ({ fetchAchievements: () => new Promise(() => {}) }))
vi.mock('$lib/lobby/sockets', async () => {
  const { readable: r } = await import('svelte/store')
  return { me: r(null) }
})
vi.mock('$lib/progress/profiles', async () => {
  const { readable: r } = await import('svelte/store')
  return {
    profileOf: () => r(null),
    profileError: () => r({ message: 'down' }),
    statusOf: () => r(null),
    refreshProfile: vi.fn(),
  }
})
vi.mock('$lib/components/Layout.svelte', () => import('./fixtures/Children.svelte'))

const Profile = (await import('../../routes/Profile.svelte')).default

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

// The profile used to open with a Back button (history.back()), which from one profile to another
// went nowhere; no page has one
it('has no back control, on your profile or another player’s', () => {
  for (const id of [undefined, 'u2']) {
    app = mount(Profile, { target: document.body, props: { params: { id } } })
    flushSync()
    expect(document.body.textContent).toContain("Couldn't load this profile.")
    expect([...document.querySelectorAll('button')].some(b => /back/i.test(b.textContent))).toBe(false)
    void unmount(app)
    app = undefined
    document.body.innerHTML = ''
  }
})
