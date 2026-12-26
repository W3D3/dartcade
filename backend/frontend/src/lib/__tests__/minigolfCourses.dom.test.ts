import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'
import { readable, writable } from 'svelte/store'
import type { CatalogPage, CoursePreview, PickerGroups } from '$lib/minigolf/catalog'
import { card, preview } from './fixtures/minigolfCourses'

const nav = vi.hoisted(() => ({ replace: vi.fn(), query: '' }))
vi.mock('svelte-spa-router', async () => {
  const { readable } = await import('svelte/store')
  return { push: vi.fn(), replace: nav.replace, querystring: readable(nav.query), location: readable('/play/minigolf/courses') }
})
vi.mock('$lib/auth', () => ({ currentUser: writable({ id: 'me', isAdmin: false }) }))
vi.mock('$lib/flags', () => ({ flag: () => readable(true) }))
const data = vi.hoisted(() => ({
  previews: new Map<string, CoursePreview | null>(),
  groups: null as { groups: PickerGroups; total: number } | null,
  pages: [] as (CatalogPage | null)[],
  /** Answers the next request instead of `pages`, when set. */
  held: null as Promise<CatalogPage> | null,
  asked: [] as unknown[],
}))
vi.mock('$lib/minigolf/catalog', async importOriginal => ({
  ...(await importOriginal<typeof import('$lib/minigolf/catalog')>()),
  loadPreview: (id: string) => Promise.resolve(data.previews.get(id) ?? null),
  loadPickerGroups: () => Promise.resolve(data.groups),
  loadCatalog: (f: unknown, offset: number) => {
    data.asked.push({ f, offset })
    const held = data.held
    data.held = null
    return held ?? Promise.resolve(data.pages.shift() ?? null)
  },
}))
vi.mock('$lib/components/Layout.svelte', () => import('./fixtures/Children.svelte'))
vi.mock('$lib/components/PageMain.svelte', () => import('./fixtures/Children.svelte'))
vi.mock('$lib/components/PageHeader.svelte', () => import('./fixtures/Nothing.svelte'))

const CourseSelector = (await import('../components/minigolf/courses/CourseSelector.svelte')).default
const MinigolfBrowse = (await import('../../routes/MinigolfBrowse.svelte')).default

const greenway = card('greenway', { name: 'Greenway', holeCount: 3, par: 7, difficulty: 1 })
const garden = card('garden', {
  name: "Lena's Garden",
  source: 'friends',
  authorName: 'lena',
  ownerUserId: 'lena',
  par: 9,
  description: 'Flower beds all round.',
})

let app: ReturnType<typeof mount> | undefined
const settle = async () => {
  for (let i = 0; i < 4; i++) await tick()
  flushSync()
}
const byText = (sel: string, text: string) => [...document.body.querySelectorAll<HTMLElement>(sel)].find(e => e.textContent.includes(text))

beforeEach(() => {
  data.previews = new Map([
    ['greenway', preview(greenway)],
    ['garden', preview(garden, [3, 3, 3])],
  ])
  data.groups = {
    groups: [
      { label: 'Official', courses: [greenway] },
      { label: "Friends'", courses: [garden] },
    ],
    total: 12,
  }
  data.pages = []
  data.asked = []
  data.held = null
  nav.replace.mockReset()
})
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

describe('the course selector', () => {
  it('shows the game’s course as a card and changes it through Choose a course', async () => {
    const onchange = vi.fn()
    app = mount(CourseSelector, { target: document.body, props: { value: 'greenway', fallbackName: 'Greenway', onchange } })
    await settle()
    expect(document.body.textContent).toContain('3 holes · par 7 · Easy')

    byText('button', 'Change course')!.click()
    await settle()
    const dialog = document.body.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('Choose a course')
    expect(byText('a', 'Browse all')?.textContent).toContain('12')
    // The game's course is picked and shown hole by hole
    expect(document.body.querySelector('[role="radio"][aria-checked="true"]')?.textContent).toContain('Greenway')
    expect(dialog.textContent).toContain('Hole 1 of 3 · par 2')

    byText('[role="radio"]', "Lena's Garden")!.click()
    await settle()
    expect(dialog.textContent).toContain('@lena')
    expect(dialog.textContent).toContain('Hole 1 of 3 · par 3')
    // Step through the holes: a click, then the arrow keys
    document.body.querySelector<HTMLButtonElement>('[aria-label="Hole 3, par 3"]')!.click()
    flushSync()
    expect(dialog.textContent).toContain('Hole 3 of 3')
    document.body
      .querySelector('[aria-label="Hole 3, par 3"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    flushSync()
    expect(dialog.textContent).toContain('Hole 1 of 3')

    byText('button', 'Use this course')!.click()
    await settle()
    expect(onchange).toHaveBeenCalledWith('garden')
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  })

  it('explains the Mixed course instead of showing holes', async () => {
    app = mount(CourseSelector, { target: document.body, props: { value: 'greenway', fallbackName: 'Greenway', onchange: vi.fn() } })
    await settle()
    byText('button', 'Change course')!.click()
    await settle()
    byText('[role="radio"]', 'Mixed course')!.click()
    await settle()
    expect(document.body.querySelector('[role="dialog"]')!.textContent).toContain('9 holes drawn at random')
  })

  it('read only, shows the course without Change course; a course the player can’t see goes by its name', async () => {
    app = mount(CourseSelector, {
      target: document.body,
      props: { value: 'hidden', fallbackName: 'Secret Links', readonly: true, onchange: vi.fn() },
    })
    await settle()
    expect(document.body.textContent).toContain('Secret Links')
    expect(byText('button', 'Change course')).toBeUndefined()
  })
})

describe('the Browse page', () => {
  const mount_ = () => {
    app = mount(MinigolfBrowse, { target: document.body })
    flushSync()
  }

  it('shows skeletons while loading, then the courses with their count and a page at a time', async () => {
    let release!: (p: CatalogPage) => void
    data.held = new Promise<CatalogPage>(r => (release = r))
    mount_()
    expect(byText('[aria-busy="true"]', 'Loading courses')).toBeDefined()
    release({ courses: [greenway, garden], total: 30, features: ['bridge'] })
    await settle()
    expect(document.body.querySelectorAll('[aria-label="Courses"] > li')).toHaveLength(2)
    expect(document.body.textContent).toContain('30 courses')
    expect(byText('button', 'Bridges')).toBeDefined()
    const play = byText('a', 'Play')!
    expect(play.getAttribute('href')).toBe('#/play?course=greenway')

    data.pages.push({ courses: [card('third')], total: 30 })
    byText('button', 'Show 24 more')!.click()
    await settle()
    expect(data.asked.at(-1)).toMatchObject({ offset: 2 })
    expect(document.body.querySelectorAll('[aria-label="Courses"] > li')).toHaveLength(3)
  })

  it('puts a filter in the address', async () => {
    data.pages.push({ courses: [greenway], total: 1, features: ['bridge'] })
    mount_()
    await settle()
    byText('button', "Friends'")!.click()
    expect(nav.replace).toHaveBeenLastCalledWith('/play/minigolf/courses?source=friends')
    byText('button', 'Bridges')!.click()
    expect(nav.replace).toHaveBeenLastCalledWith('/play/minigolf/courses?features=bridge')
  })

  it('says why the list is empty, and opens a course’s preview with Play this course', async () => {
    data.pages.push({ courses: [], total: 0, features: [] })
    mount_()
    await settle()
    expect(document.body.textContent).toContain('There are no courses yet.')

    if (app) void unmount(app)
    document.body.innerHTML = ''
    data.pages.push({ courses: [garden], total: 1 })
    mount_()
    await settle()
    byText('button', 'Preview')!.click()
    await settle()
    const dialog = document.body.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain('3 holes · par 9')
    // The course's own words sit above its holes, once, not over the hole
    expect(dialog.textContent).toContain('by lena')
    expect(dialog.textContent.split('Flower beds all round.').length).toBe(2)
    expect(dialog.querySelector('[role="img"]')?.parentElement?.textContent).not.toContain('Flower beds')
    expect(dialog.textContent).toContain('Hole 1 of 3 · par 3')
    expect(byText('a', 'Play this course')?.getAttribute('href')).toBe('#/play?course=garden')
    expect(byText('button', 'Make a copy')).toBeDefined()
    expect(byText('button', 'Report')).toBeDefined()
  })
})
