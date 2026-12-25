import { test, expect, type Page } from '@playwright/test'
import { VIEW, open, shot, type View } from './helpers.js'

// The admin page for the daily and weekly missions (Admin-Missions artboard); docs/admin-mission-sets/*.png.
// The artboard's week, here Monday 16 to Sunday 22 Nov 2026 (the artboard's dates are a day off the
// calendar), seen on Wednesday the 18th: the clock is set to it and the schedule, pool and audit are answered.

const TODAY = '2026-11-18'
const hit = (targets: string[], hits = 1, o: object = {}) => ({ type: 'hit', targets, hits, inARow: false, order: 'any', ...o })
const mission = (name: string, difficulty: string, steps: unknown[] = [hit(['20'], 5)], o: object = {}) => ({
  name,
  description: '',
  difficulty,
  order: 'any',
  onFail: 'retry',
  pause: true,
  rankBy: 'time',
  steps,
  ...o,
})
const TREBLE_TRACKER = mission(
  'Treble tracker',
  'hard',
  [hit(['T20'], 3, { within: 'visit' }), hit(['T19'], 3, { within: 'visit' }), hit(['T18'], 3, { within: 'visit' })],
  { order: 'in_order', timeLimit: 600 },
)

const DAYS = ['16', '17', '18', '19', '20', '21', '22'].map(d => `2026-11-${d}`)
// The days after it are filled, but next week's weekly slots: the artboard's Needs attention
const LATER = ['23', '24', '25', '26', '27', '28', '29', '30'].map(d => `2026-11-${d}`)
const ROWS: Record<string, (string | null)[]> = {
  easy: ['Bull warm-up', 'Single 20s', 'Warm-up bulls', 'Treble tour', 'Lucky sevens', 'Top half', 'Double out 32'],
  medium: ['Shanghai 1–3', 'Ton club', 'Double ladder', 'Checkout 81', 'Around the doubles', 'Cricket closer', null],
  hard: ['Ton-eighty hunt', 'Five bulls, one visit', 'Ton-forty run', 'Big fish 170', 'Treble tracker', null, 'Bull finish 101'],
}
const CLEARED: Record<string, number> = {
  'Bull warm-up': 74,
  'Single 20s': 69,
  'Warm-up bulls': 41,
  'Shanghai 1–3': 38,
  'Ton club': 44,
  'Double ladder': 17,
  'Ton-eighty hunt': 9,
  'Five bulls, one visit': 12,
  'Ton-forty run': 4,
}
const WEEKLY: [string, string, unknown[], object, number, number][] = [
  [
    'easy',
    'Clock climber',
    [hit([...Array.from({ length: 20 }, (_, i) => String(i + 1)), 'B'], 1, { order: 'in_order', within: 60 })],
    {},
    1284,
    52,
  ],
  [
    'medium',
    'Checkout week',
    [61, 72, 85, 94, 100].map(start => ({ type: 'checkout', start, maxDarts: 9, finish: 'double' })),
    { timeLimit: 1800 },
    903,
    21,
  ],
  [
    'hard',
    'The 170 gauntlet',
    [
      { type: 'checkout', start: 170, maxDarts: 9, finish: 'double' },
      hit(['T20'], 3, { within: 'visit' }),
      { type: 'checkout', start: 50, maxDarts: 3, finish: 'double' },
    ],
    { order: 'in_order', timeLimit: 900 },
    611,
    3,
  ],
]

const id = (name: string) => `m-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

function slots() {
  const out = []
  for (const [difficulty, names] of Object.entries(ROWS))
    for (const [i, name] of names.entries()) {
      if (!name) continue
      const startsOn = DAYS[i]
      const rate = CLEARED[name]
      out.push({
        period: 'daily',
        difficulty,
        startsOn,
        liveAt: 'local',
        xp: null,
        mission: { id: id(name), mission: name === 'Treble tracker' ? TREBLE_TRACKER : mission(name, difficulty) },
        started: startsOn <= '2026-11-19',
        players: rate === undefined ? 0 : 100,
        clears: rate ?? 0,
        avgTimeMs: rate === undefined ? null : 240_000,
      })
    }
  for (const startsOn of LATER)
    for (const difficulty of ['easy', 'medium', 'hard'])
      out.push({
        period: 'daily',
        difficulty,
        startsOn,
        liveAt: 'local',
        xp: null,
        mission: { id: id(`later ${difficulty}`), mission: mission('Scheduled later', difficulty) },
        started: false,
        players: 0,
        clears: 0,
        avgTimeMs: null,
      })
  for (const [difficulty, name, steps, o, players, rate] of WEEKLY)
    out.push({
      period: 'weekly',
      difficulty,
      startsOn: DAYS[0],
      liveAt: 'local',
      xp: null,
      mission: { id: id(name), mission: mission(name, difficulty, steps, o) },
      started: true,
      players,
      clears: Math.round((players * rate) / 100),
      avgTimeMs: 400_000,
    })
  return out
}

const REWARDS = { daily: { easy: 30, medium: 60, hard: 120, bonus: 100 }, weekly: { easy: 150, medium: 300, hard: 600, bonus: 500 } }

function pool() {
  const entry = (
    name: string,
    difficulty: string,
    o: { official?: boolean; plays?: number; dates?: string[]; rate?: number | null; m?: object } = {},
  ) => ({
    card: {
      id: id(name),
      mission: o.m ?? mission(name, difficulty),
      visibility: 'public',
      official: o.official ?? true,
      author: o.official === false ? { id: 'u-lena', name: 'Lena' } : null,
      plays: o.plays ?? 40,
      yourBest: null,
      friendsBest: null,
      tries: 0,
      hidden: null,
      canEdit: true,
      draft: false,
      tested: true,
      createdAt: '2026-10-01T10:00:00.000Z',
      updatedAt: '2026-10-01T10:00:00.000Z',
    },
    games: o.plays ?? 40,
    clearRate: o.rate === undefined ? 0.4 : o.rate,
    avgTimeMs: 300_000,
    dates: o.dates ?? [],
  })
  return [
    entry('Bull warm-up', 'easy', { dates: ['2026-11-16'], rate: 0.74 }),
    entry('Checkout 64', 'medium', { rate: 0.33 }),
    entry('Double trouble 3×', 'hard', { dates: ['2026-10-12'], rate: 0.08 }),
    entry('Shanghai night', 'hard', { official: false, plays: 2100, rate: 0.14 }),
    entry('Treble tracker', 'hard', { dates: ['2026-11-20'], rate: 0.11, m: TREBLE_TRACKER }),
    entry('Lucky sevens', 'easy', { dates: ['2026-11-20'], rate: 0.6 }),
    entry('Around the doubles', 'medium', { dates: ['2026-11-20'], rate: 0.27 }),
    entry('Big fish 170', 'hard', { dates: ['2026-11-19'], rate: 0.05 }),
  ]
}

const AUDIT = [
  [
    '2026-11-19T09:12:00.000Z',
    'missions.slot.set',
    'daily:hard:2026-11-20',
    { missionId: id('Treble tracker'), xp: null, liveAt: 'local' },
  ],
  ['2026-11-18T17:40:00.000Z', 'missions.slot.swap', 'daily:easy:2026-11-21', { missionId: id('Top half'), xp: null, liveAt: 'local' }],
  ['2026-11-18T17:40:00.000Z', 'missions.slot.swap', 'daily:easy:2026-11-20', { missionId: id('Lucky sevens'), xp: null, liveAt: 'local' }],
  [
    '2026-11-17T08:03:00.000Z',
    'missions.slot.autofill',
    'daily:medium:2026-11-21',
    { missionId: id('Cricket closer'), xp: null, liveAt: 'local' },
  ],
  ['2026-11-16T20:15:00.000Z', 'missions.rewards', 'rewards', REWARDS],
].map(([at, action, target, detail]) => ({ at, admin: 'Christoph', action, target, detail }))

async function mock(page: Page, o: { empty?: boolean; failing?: boolean } = {}): Promise<void> {
  const all = o.empty ? [] : slots()
  await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00Z`))
  await page.route('**/api/admin/mission-sets?*', r => {
    if (o.failing) return r.fulfill({ status: 500, json: { error: 'internal' } })
    const q = new URL(r.request().url()).searchParams
    const [from, to] = [q.get('from') ?? '', q.get('to') ?? '']
    return r.fulfill({ json: { today: TODAY, rewards: REWARDS, slots: all.filter(s => s.startsOn >= from && s.startsOn <= to) } })
  })
  await page.route('**/api/admin/mission-sets/pool', r => r.fulfill({ json: { missions: o.empty ? [] : pool() } }))
  await page.route('**/api/admin/mission-sets/audit', r => r.fulfill({ json: { entries: AUDIT } }))
}

const SIZES: [string, View][] = [
  ['desktop', VIEW.wide],
  ['phone', { ...VIEW.phone, height: 1600 }],
]
const dir = 'admin-mission-sets'

for (const [size, view] of SIZES) {
  test(`the admin schedule, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page)
    await page.goto('/#/admin/missions')
    await expect(page.getByRole('button', { name: 'Hard daily 2026-11-20: Treble tracker' })).toBeVisible()
    await shot(page, `${dir}/schedule-${size}.png`, { fullPage: true })

    // An empty slot opens on the picker: Hard missions only, the recent ones refused
    await page.getByRole('button', { name: 'Hard daily 2026-11-21: empty' }).click()
    const dialog = page.getByTestId('slot-dialog')
    await expect(dialog.getByRole('list', { name: 'Hard missions' })).toBeVisible()
    await shot(page, `${dir}/picker-${size}.png`)
    await page.keyboard.press('Escape')

    // A scheduled slot ahead: its steps, settings and actions; a bad XP is caught before saving
    await page.getByRole('button', { name: 'Hard daily 2026-11-20: Treble tracker' }).click()
    await dialog.getByRole('textbox').fill('12.5')
    await expect(dialog.getByText('Enter a whole number from 0 to 10,000.')).toBeVisible()
    await shot(page, `${dir}/slot-${size}.png`)
    await ctx.close()
  })
}

test('the admin page: month, rewards, empty, error', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  await mock(page)
  await page.goto('/#/admin/missions')
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Month' }).click()
  await expect(page.getByRole('grid', { name: 'Month schedule' })).toBeVisible()
  await shot(page, `${dir}/month-desktop.png`)
  await page.getByRole('button', { name: 'Edit defaults' }).click()
  await page.getByRole('spinbutton', { name: 'daily hard XP' }).fill('')
  await shot(page, `${dir}/rewards-desktop.png`)
  await ctx.close()

  const empty = await open(browser, 'admin', VIEW.wide)
  await mock(empty.page, { empty: true })
  await empty.page.goto('/#/admin/missions')
  await expect(empty.page.getByRole('button', { name: 'Hard daily 2026-11-20: empty' })).toBeVisible()
  await shot(empty.page, `${dir}/empty-desktop.png`)
  await empty.ctx.close()

  const failing = await open(browser, 'admin', VIEW.wide)
  await mock(failing.page, { failing: true })
  await failing.page.goto('/#/admin/missions')
  await expect(failing.page.getByText('Couldn’t load the schedule')).toBeVisible()
  await shot(failing.page, `${dir}/error-desktop.png`)
  await failing.ctx.close()
})

for (const [size, view] of SIZES)
  test(`the admin page: pool, results, audit, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page)
    for (const tab of ['pool', 'results', 'audit']) {
      await page.goto(`/#/admin/missions/${tab}`)
      await expect(page.getByRole('navigation', { name: 'Mission admin' }).locator('a[aria-current="page"]')).toBeVisible()
      await page.waitForLoadState('networkidle')
      await shot(page, `${dir}/${tab}-${size}.png`)
    }
    await ctx.close()
  })
