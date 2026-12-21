import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { readable, writable } from 'svelte/store'
import { DEFAULT_EQUIPPED } from '$shared/progression.js'

vi.mock('svelte-spa-router', () => ({ push: vi.fn() }))
vi.mock('$lib/auth', () => ({ currentUser: writable({ id: 'u1', avatar: { kind: 'none' }, pictures: [] }) }))
vi.mock('$lib/flags', () => ({ flag: () => readable(true) }))
vi.mock('$lib/lobby/sockets', async () => {
  const { readable: r } = await import('svelte/store')
  return { me: Object.assign(r(null), { xp: r(null) }) }
})
vi.mock('$lib/components/Layout.svelte', () => import('./fixtures/Children.svelte'))
vi.mock('$lib/components/PageHeader.svelte', () => import('./fixtures/Nothing.svelte'))
vi.mock('$lib/components/progress/ProfileCard.svelte', () => import('./fixtures/Nothing.svelte'))

const server = vi.hoisted(() => ({ progressOk: false }))
const progress = { xp: 0, level: 1, streak: null, challengesToClaim: 0, perks: { unlocked: [], equipped: DEFAULT_EQUIPPED } }
const profile = { id: 'u1', name: 'Anna', avatar: { kind: 'none' }, look: DEFAULT_EQUIPPED }
vi.mock('$lib/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('$lib/api/client')>()),
  api: {
    GET: (path: string) => {
      if (path === '/api/progress/me' && !server.progressOk)
        return Promise.resolve({
          error: { error: 'internal' },
          response: new Response(null, { status: 500, headers: { 'x-request-id': 'req-42' } }),
        })
      return Promise.resolve({ data: path === '/api/progress/me' ? progress : profile, response: new Response(null) })
    },
  },
}))

const Customise = (await import('../../routes/Customise.svelte')).default

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

const settle = async () => {
  await new Promise(r => setTimeout(r, 0))
  flushSync()
}

// Progression is known at mount on every visit from inside the app: the page once read the draft
// before declaring it and threw, leaving a blank screen
it('draws the page when progression is already on at mount', async () => {
  server.progressOk = true
  app = mount(Customise, { target: document.body, props: { params: { tab: 'frame' } } })
  await settle()
  expect(document.querySelectorAll('nav[aria-label="Customise"] a')).toHaveLength(7)
  expect(document.querySelector('[role="alert"]')).toBeNull()
})

it('shows an error with the request id and Retry when your progress fails to load, then the page once it loads', async () => {
  server.progressOk = false
  app = mount(Customise, { target: document.body, props: { params: { tab: 'frame' } } })
  await settle()
  const alert = document.querySelector('[role="alert"]')
  expect(alert?.textContent).toContain("Couldn't load your card.")
  expect(alert?.textContent).toContain('req-42')
  expect(document.querySelector('nav[aria-label="Customise"]')).toBeNull()

  server.progressOk = true
  ;[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Retry')!.click()
  await settle()
  expect(document.querySelector('[role="alert"]')).toBeNull()
  expect(document.querySelectorAll('nav[aria-label="Customise"] a')).toHaveLength(7)
})
