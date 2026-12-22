import { test, expect, type Page } from '@playwright/test'
import { VIEW, endActiveGames, leaveLobby, open, shot, type View } from './helpers.js'
import { artboardCards, mockList } from './missionFixtures.js'

// The daily and weekly mission sets on top of the Missions page (Missions, Tablet-Missions,
// Missions-Phone artboards); docs/mission-sets/<scene>-<size>.png. The sets are answered here with the
// artboards' six missions: the easy daily and the easy weekly cleared, a 6-day streak.

const base = { description: '', onFail: 'retry', pause: true, rankBy: 'time' }
const mission = (name: string, difficulty: string, order: string, steps: unknown[], timeLimit?: number) => ({
  ...base,
  name,
  difficulty,
  order,
  steps,
  ...(timeLimit ? { timeLimit } : {}),
})
const checkout = (start: number, maxDarts = 9) => ({ type: 'checkout', start, maxDarts, finish: 'double' })
const clock = [...Array.from({ length: 20 }, (_, i) => String(i + 1)), 'B']

const SETS = {
  daily: [
    mission('Warm-up bulls', 'easy', 'any', [{ type: 'hit', targets: ['B'], hits: 5, inARow: false, order: 'any', within: 24 }]),
    mission('Double ladder', 'medium', 'any', [
      { type: 'hit', targets: ['D20', 'D16', 'D8'], hits: 1, inARow: false, order: 'in_order', within: 18 },
    ]),
    mission('Ton-forty run', 'hard', 'any', [{ type: 'visits', compare: 'at_least', points: 140, visits: 3, inARow: true }], 600),
  ],
  weekly: [
    mission('Clock climber', 'easy', 'any', [{ type: 'hit', targets: clock, hits: 1, inARow: false, order: 'in_order', within: 60 }]),
    mission('Checkout week', 'medium', 'any', [checkout(61), checkout(72), checkout(85), checkout(94), checkout(100)], 1800),
    mission(
      'The 170 gauntlet',
      'hard',
      'in_order',
      [checkout(170), { type: 'hit', targets: ['T20'], hits: 3, inARow: false, order: 'any', within: 'visit' }, checkout(50, 3)],
      900,
    ),
  ],
}
const XP = { daily: [30, 60, 120], weekly: [150, 300, 600] }

function card(m: ReturnType<typeof mission>, i: number) {
  return {
    id: `set-${i}-${m.name}`,
    mission: m,
    visibility: 'public',
    official: true,
    author: null,
    plays: 40,
    yourBest: null,
    friendsBest: null,
    tries: 0,
    hidden: null,
    canEdit: false,
    draft: false,
    tested: true,
    createdAt: '2026-11-20T10:00:00.000Z',
    updatedAt: '2026-11-20T10:00:00.000Z',
  }
}

async function mockSets(page: Page): Promise<void> {
  const now = Date.now()
  const set = (period: 'daily' | 'weekly', left: number, bonus: number) => ({
    period,
    endsAt: new Date(now + left).toISOString(),
    bonus,
    bonusEarned: false,
    slots: SETS[period].map((m, i) => ({
      difficulty: m.difficulty,
      startsOn: '2026-11-21',
      xp: XP[period][i],
      mission: card(m, i),
      clear:
        i === 0
          ? {
              at: '2026-11-21T09:00:00.000Z',
              timeMs: period === 'daily' ? 72_000 : 245_000,
              darts: period === 'daily' ? 14 : 52,
              xp: XP[period][0],
            }
          : null,
    })),
  })
  await page.route('**/api/missions/sets', r =>
    r.fulfill({
      json: {
        daily: set('daily', (9 * 3600 + 42 * 60 + 10) * 1000, 100),
        weekly: set('weekly', (4 * 86_400 + 9 * 3600) * 1000, 500),
        streak: 6,
      },
    }),
  )
}

const SIZES: [string, View][] = [
  ['desktop', VIEW.wide],
  ['tablet', VIEW.tablet],
  ['phone', { ...VIEW.phone, height: 1400 }],
]

for (const [size, view] of SIZES) {
  test(`the daily and weekly sets, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await endActiveGames(page)
    await leaveLobby(page)
    await mockList(page, await artboardCards(page))
    await mockSets(page)
    await page.goto('/#/play/missions')
    await expect(page.getByRole('region', { name: 'Daily missions' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Weekly missions' }).getByText('The 170 gauntlet')).toBeVisible()
    await shot(page, `mission-sets/list-${size}.png`)
    if (size === 'desktop') {
      await page.getByRole('button', { name: 'Play Double ladder' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await shot(page, 'mission-sets/start-desktop.png')
    }
    await ctx.close()
  })
}
