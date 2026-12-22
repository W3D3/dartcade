import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { get } from 'svelte/store'

vi.mock('svelte-spa-router', async () => {
  const { readable } = await import('svelte/store')
  return { push: vi.fn(), location: readable('/') }
})

const { sidebarCollapsed } = await import('$lib/sidebar')
const Toggle = (await import('../components/SidebarToggle.svelte')).default
const SideNav = (await import('../components/SideNav.svelte')).default
const NavRail = (await import('../components/NavRail.svelte')).default

const roots: ReturnType<typeof mount>[] = []
beforeEach(() => {
  localStorage.clear()
  sidebarCollapsed.set(false)
})
afterEach(() => {
  roots.splice(0).forEach(r => void unmount(r))
  document.body.innerHTML = ''
})

const nav = (name: string) => document.querySelector<HTMLElement>(`[data-test="${name}"] nav`)!
function setup() {
  for (const [name, C] of [
    ['toggle', Toggle],
    ['SideNav', SideNav],
    ['NavRail', NavRail],
  ] as const) {
    const target = document.body.appendChild(document.createElement('div'))
    target.dataset.test = name
    roots.push(mount(C, { target }))
  }
  flushSync()
  return document.querySelector<HTMLButtonElement>('[data-test="toggle"] button')!
}

it('starts expanded: the side nav on desktops, the rail only on tablets', () => {
  const button = setup()
  expect(button.getAttribute('aria-label')).toBe('Collapse sidebar')
  expect(button.getAttribute('aria-expanded')).toBe('true')
  expect(button.className).toContain('xl:flex')
  expect(nav('SideNav').className).toContain('xl:flex')
  expect(nav('NavRail').className).toContain('xl:hidden')
})

it('folds to the tablet rail, keeps focus on the button and remembers it on this device', () => {
  const button = setup()
  button.focus()
  button.click()
  flushSync()
  expect(get(sidebarCollapsed)).toBe(true)
  expect(button.getAttribute('aria-label')).toBe('Expand sidebar')
  expect(button.getAttribute('aria-expanded')).toBe('false')
  expect(document.activeElement).toBe(button)
  expect(nav('SideNav').className).not.toContain('xl:flex')
  expect(nav('NavRail').className).not.toContain('xl:hidden')
  expect(localStorage.getItem('dartcade.sidebarCollapsed')).toBe('1')

  button.click()
  flushSync()
  expect(button.getAttribute('aria-expanded')).toBe('true')
  expect(nav('SideNav').className).toContain('xl:flex')
  expect(localStorage.getItem('dartcade.sidebarCollapsed')).toBe('0')
})

it('reads the choice back on the next visit, expanded without one or without storage', async () => {
  const fresh = async () => {
    vi.resetModules()
    return get((await import('$lib/sidebar')).sidebarCollapsed)
  }
  expect(await fresh()).toBe(false)
  localStorage.setItem('dartcade.sidebarCollapsed', '1')
  expect(await fresh()).toBe(true)
  vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new Error('blocked')
  })
  expect(await fresh()).toBe(false)
  vi.restoreAllMocks()
})
