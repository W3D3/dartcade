import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { writable } from 'svelte/store'
import type { AdminMissionSets, AdminSlot, PoolEntry } from '$lib/admin/missionSets'

vi.mock('svelte-spa-router', async () => {
  const { readable } = await import('svelte/store')
  return { push: vi.fn(), replace: vi.fn(), querystring: readable(''), location: readable('/admin/missions') }
})
vi.mock('$lib/auth', () => ({ currentUser: writable({ id: 'a', isAdmin: true }) }))
const api = vi.hoisted(() => ({
  schedule: null as (() => Promise<AdminMissionSets | null>) | null,
  setSlot: vi.fn(),
  removeSlot: vi.fn(),
}))
vi.mock('$lib/admin/missionSets', async importOriginal => ({
  ...(await importOriginal<typeof import('$lib/admin/missionSets')>()),
  loadSchedule: () => api.schedule?.() ?? Promise.resolve(null),
  loadPool: () => Promise.resolve(POOL),
  loadAudit: () => Promise.resolve([]),
  setSlot: api.setSlot,
  removeSlot: api.removeSlot,
}))
vi.mock('$lib/components/Layout.svelte', () => import('./fixtures/Children.svelte'))
vi.mock('$lib/components/PageMain.svelte', () => import('./fixtures/Children.svelte'))
vi.mock('$lib/components/PageHeader.svelte', () => import('./fixtures/Nothing.svelte'))

const Page = (await import('../../routes/AdminMissions.svelte')).default

// Wednesday 18 Nov 2026: the week shown is Mon 16 to Sun 22
const TODAY = '2026-11-18'
const mission = (name: string, difficulty: string) => ({
  name,
  description: '',
  difficulty,
  order: 'any',
  onFail: 'retry',
  pause: true,
  rankBy: 'time',
  steps: [{ type: 'hit', targets: ['20'], hits: 5, inARow: false, order: 'any' }],
})
const slot = (startsOn: string, difficulty: 'easy' | 'medium' | 'hard', name: string, o: Partial<AdminSlot> = {}): AdminSlot =>
  ({
    period: 'daily',
    difficulty,
    startsOn,
    liveAt: 'local',
    xp: null,
    mission: { id: `m-${name}`, mission: mission(name, difficulty) },
    started: startsOn <= TODAY,
    players: 0,
    clears: 0,
    avgTimeMs: null,
    ...o,
  }) as AdminSlot
const entry = (name: string, difficulty: string, dates: string[] = []): PoolEntry =>
  ({
    card: { id: `m-${name}`, mission: mission(name, difficulty), official: true, author: null, plays: 3 },
    games: 3,
    clearRate: 0.5,
    avgTimeMs: null,
    dates,
  }) as unknown as PoolEntry
const POOL = [entry('Bull warm-up', 'easy', ['2026-11-16']), entry('Big fish', 'hard', ['2026-11-01']), entry('Ton club', 'hard')]
const REWARDS = { daily: { easy: 30, medium: 60, hard: 120, bonus: 100 }, weekly: { easy: 150, medium: 300, hard: 600, bonus: 500 } }
const SETS: AdminMissionSets = {
  today: TODAY,
  rewards: REWARDS,
  slots: [slot(TODAY, 'easy', 'Warm-up bulls', { players: 10, clears: 4 }), slot('2026-11-19', 'medium', 'Checkout 81')],
}

let app: ReturnType<typeof mount> | undefined
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`))
  api.schedule = () => Promise.resolve(SETS)
  api.setSlot.mockReset().mockResolvedValue({ ok: true })
  api.removeSlot.mockReset().mockResolvedValue({ ok: true })
})
afterEach(() => {
  vi.useRealTimers()
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})
const settle = async () => {
  for (let i = 0; i < 3; i++) await new Promise(r => setTimeout(r, 0))
  flushSync()
}
const text = (el: Element | null | undefined) => el?.textContent.replace(/\s+/g, ' ').trim() ?? ''
const button = (name: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)
const byText = (label: string) => [...document.querySelectorAll('button')].find(b => text(b) === label)
const dialog = () => document.querySelector('[data-testid="slot-dialog"]')
const start = async () => {
  app = mount(Page, { target: document.body })
  await settle()
}

it('holds the schedule’s place with a skeleton while it loads', async () => {
  api.schedule = () => new Promise(() => undefined)
  await start()
  expect(document.querySelector('[aria-label="Loading the schedule"][aria-busy="true"]')).not.toBeNull()
  expect(button('Easy daily 2026-11-18: Warm-up bulls')).toBeNull()
})

it('says the schedule couldn’t load and offers to try again', async () => {
  api.schedule = () => Promise.resolve(null)
  await start()
  expect(document.body.textContent).toContain('Couldn’t load the schedule')
  expect(byText('Try again')).toBeDefined()
})

it('shows the week, what players see now and the empty slots ahead', async () => {
  await start()
  expect(button('Easy daily 2026-11-18: Warm-up bulls')).not.toBeNull()
  expect(button('Hard daily 2026-11-20: empty')).not.toBeNull()
  expect(text(button('Daily Easy: Warm-up bulls'))).toContain('40% cleared')
  expect(button('Weekly Hard: no mission')).not.toBeNull()
  expect(document.body.textContent).toContain('Daily Hard is empty')
})

it('opens an empty slot on the picker: its difficulty only, a recent mission refused and listed last, a pick scheduled with a toast', async () => {
  await start()
  button('Hard daily 2026-11-20: empty')!.click()
  await settle()
  expect(text(dialog()?.parentElement)).toContain('Daily Hard · Fri 20 Nov')
  const rows = [...(dialog()?.querySelectorAll('[aria-label="Hard missions"] button') ?? [])] as HTMLButtonElement[]
  expect(rows.map(r => text(r.querySelector('.font-semibold')))).toEqual(['Ton club', 'Big fish'])
  expect(rows[1]?.disabled).toBe(true)
  expect(text(rows[1])).toContain('too recent')
  rows[0].click()
  await settle()
  expect(api.setSlot).toHaveBeenCalledWith(
    { period: 'daily', difficulty: 'hard', startsOn: '2026-11-20' },
    { missionId: 'm-Ton club', xp: null, liveAt: 'local' },
  )
  expect(document.querySelector('[role="status"]')?.textContent).toContain('Ton club scheduled for Daily Hard · Fri 20 Nov.')
})

it('shows a slot that went live without a mission as missed, with no picker', async () => {
  await start()
  // No row for this week's Hard weekly: the server sends none, it is live all the same
  button('Weekly Hard: no mission')!.click()
  await settle()
  expect(dialog()!.textContent).toContain('No mission was scheduled before this slot went live')
  expect(dialog()!.querySelector('[aria-label="Hard missions"]')).toBeNull()
  // nor does the calendar offer to assign today's or a past day's empty slot
  expect(text(button('Hard daily 2026-11-18: empty'))).not.toContain('Assign')
  expect(text(button('Hard daily 2026-11-20: empty'))).toContain('Assign')
})

it('offers to swap only with slots that haven’t gone live', async () => {
  const { slotId, swapTargets, viewDays } = await import('$lib/admin/missionSets')
  const slots = new Map(SETS.slots.map(s => [slotId(s), s]))
  const k = { period: 'daily' as const, difficulty: 'medium' as const, startsOn: '2026-11-19' }
  // Today's Medium has no row and is live all the same: it is not offered, nor are the past days
  expect(swapTargets(k, viewDays('week', TODAY), slots, TODAY).map(o => o.startsOn)).toEqual(['2026-11-20', '2026-11-21', '2026-11-22'])
})

it('shows the server’s refusal as an error toast', async () => {
  api.setSlot.mockResolvedValue({ error: 'That mission is scheduled within 30 days already.' })
  await start()
  button('Hard daily 2026-11-20: empty')!.click()
  await settle()
  dialog()!.querySelectorAll<HTMLButtonElement>('[aria-label="Hard missions"] button')[0].click()
  await settle()
  expect(document.querySelector('[role="status"]')?.textContent).toContain('scheduled within 30 days already')
})

it('checks the XP before saving and asks before emptying a slot', async () => {
  await start()
  button('Medium daily 2026-11-19: Checkout 81')!.click()
  await settle()
  const xp = dialog()!.querySelector<HTMLInputElement>('input[inputmode="numeric"]')!
  xp.value = '12.5'
  xp.dispatchEvent(new Event('input', { bubbles: true }))
  flushSync()
  expect(dialog()!.textContent).toContain('Enter a whole number from 0 to 10,000.')
  expect(byText('Save settings')?.disabled).toBe(true)
  xp.value = '80'
  xp.dispatchEvent(new Event('input', { bubbles: true }))
  flushSync()
  expect(byText('Save settings')?.disabled).toBe(false)

  byText('Empty slot')!.click()
  await settle()
  expect(document.body.textContent).toContain('Empty this slot?')
  expect(api.removeSlot).not.toHaveBeenCalled()
  ;[...document.querySelectorAll('button')]
    .filter(b => text(b) === 'Empty slot')
    .at(-1)!
    .click()
  await settle()
  expect(api.removeSlot).toHaveBeenCalledWith({ period: 'daily', difficulty: 'medium', startsOn: '2026-11-19' })
  expect(document.querySelector('[role="status"]')?.textContent).toContain('Daily Medium · Thu 19 Nov is empty now.')
})
