import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'

const router = vi.hoisted(() => ({ qs: undefined as unknown as import('svelte/store').Writable<string> }))
vi.mock('svelte-spa-router', async () => {
  const { readable, writable: w } = await import('svelte/store')
  router.qs = w('')
  return { replace: vi.fn(), push: vi.fn(), querystring: router.qs, location: readable('/stats/cricket') }
})
vi.mock('$lib/flags', async () => {
  const { readable } = await import('svelte/store')
  return { flag: () => readable(true), flagsLoaded: readable(true) }
})
const answers = new Map<string, (v: unknown) => void>()
const get = vi.fn((path: string, opts: { params: { query: { range: string } } }) =>
  path === '/api/stats/modes'
    ? Promise.resolve({
        data: {
          range: 'days30',
          modes: [
            { mode: 'x01', games: 3 },
            { mode: 'cricket', games: 9 },
          ],
        },
      })
    : new Promise(r => answers.set(opts.params.query.range, r)),
)
vi.mock('$lib/api', () => ({ api: { GET: (...a: Parameters<typeof get>) => get(...a) } }))
vi.mock('$lib/components/Layout.svelte', () => import('./stubLayout.svelte'))
vi.mock('$lib/components/stats/CricketStats.svelte', () => import('./fixtures/StatsProbe.svelte'))

const Stats = (await import('../../routes/Stats.svelte')).default

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  answers.clear()
  get.mockClear()
  router.qs.set('')
  vi.useRealTimers()
})

const $ = (sel: string) => document.body.querySelector(sel)
const body = () => $('[data-testid="stats-body"]')?.textContent
const skeleton = () => $('[aria-label="Loading your stats"]')
const answer = (range: string) => answers.get(range)?.({ data: { range, games: 9 } })
const statsCalls = () => get.mock.calls.filter(([p]) => p === '/api/stats/cricket').length

function open() {
  vi.useFakeTimers()
  app = mount(Stats, { target: document.body, props: { params: { mode: 'cricket' } } })
  flushSync()
}

describe('Stats page loading', () => {
  it('shows a skeleton on the first load, then the numbers', async () => {
    open()
    expect(skeleton()).not.toBeNull()
    expect(body()).toBeUndefined()
    answer('days30')
    await vi.advanceTimersByTimeAsync(1000)
    expect(skeleton()).toBeNull()
    expect(body()).toBe('days30')
  })

  it('keeps the page and the old numbers while another range loads, and caches each range', async () => {
    open()
    answer('days30')
    await vi.advanceTimersByTimeAsync(1000)
    const tabs = $('nav[aria-label="Game mode"]')
    const picker = $('[aria-label="Period"]')

    router.qs.set('range=all')
    await vi.advanceTimersByTimeAsync(1000)
    expect(skeleton()).toBeNull()
    expect(body()).toBe('days30')
    expect($('[aria-busy="true"]')?.contains($('[data-testid="stats-body"]'))).toBe(true)
    expect($('nav[aria-label="Game mode"]')).toBe(tabs)
    expect($('[aria-label="Period"]')).toBe(picker)

    answer('all')
    await vi.advanceTimersByTimeAsync(0)
    expect(body()).toBe('all')
    expect($('[aria-busy="true"]')).toBeNull()

    router.qs.set('')
    await vi.advanceTimersByTimeAsync(0)
    expect(body()).toBe('days30')
    expect(statsCalls()).toBe(2)
  })

  it('puts the range in the page header, beside the title', () => {
    open()
    const header = $('h1')?.parentElement?.parentElement
    expect(header?.contains($('[aria-label="Period"]'))).toBe(true)
    expect(header?.contains($('nav[aria-label="Game mode"]'))).toBe(false)
  })

  it('shows an empty mode as an icon beside its title, a Play button to the game and a way to all time', async () => {
    open()
    answers.get('days30')?.({ data: { range: 'days30', games: 0 } })
    await vi.advanceTimersByTimeAsync(1000)
    const h2 = $('h2')
    expect(h2?.textContent).toBe('No Cricket in the last 30 days')
    expect(h2?.parentElement?.querySelector('svg')).not.toBeNull()
    const play = [...document.body.querySelectorAll('a')].find(a => a.textContent.trim() === 'Play Cricket')
    expect(play?.getAttribute('href')).toBe('#/play/cricket')
    const all = [...document.body.querySelectorAll('a')].find(a => a.textContent.trim() === 'Show all time')
    expect(all?.getAttribute('href')).toBe('#/stats/cricket?range=all')
  })
})
