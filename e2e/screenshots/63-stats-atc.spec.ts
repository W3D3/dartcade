import fs from 'fs'
import { test, expect, type Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'
import { mockStatsModes } from './statsModes.js'

// Stats' Around the Clock page (Stats-ATC.dc.html) as Admin sees it (stats.enabled is on for admins), its
// numbers mocked with the artboard's (stats-atc.json), and with nothing played in the period.

const FILLED = JSON.parse(fs.readFileSync(new URL('./stats-atc.json', import.meta.url), 'utf8')) as Record<string, unknown>
const EMPTY = {
  ...FILLED,
  games: 0,
  finished: 0,
  bestFinish: null,
  averageFinish: null,
  darts: 0,
  hits: 0,
  streak: null,
  overall: null,
  finishes: [],
  bestGame: [],
  insights: [],
}

async function mock(page: Page, answer: 'filled' | 'empty') {
  await mockStatsModes(page, { atc: answer === 'filled' ? 6 : 0 })
  await page.route('**/api/stats/atc*', route => route.fulfill({ json: answer === 'filled' ? FILLED : EMPTY }))
}

test('stats atc page', async ({ browser }) => {
  for (const [view, file] of [
    [{ ...VIEW.wide, height: 1250 }, 'stats/stats-atc-desktop.png'],
    [{ ...VIEW.tabletPortrait, height: 2300 }, 'stats/stats-atc-tablet.png'],
    [{ ...VIEW.phone, height: 2200 }, 'stats/stats-atc-phone.png'],
    [{ ...VIEW.smallPhone, height: 2300 }, 'stats/stats-atc-phone-360.png'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page, 'filled')
    await page.goto('/#/stats/atc')
    // The page's code loads on demand: slow on a busy machine
    await expect(page.getByRole('heading', { name: 'Did you know?' })).toBeVisible({ timeout: 20_000 })
    await shot(page, file)
    await ctx.close()
  }
})

test('stats atc empty', async ({ browser }) => {
  for (const [view, size] of [
    [VIEW.desktop, 'desktop'],
    [VIEW.phone, 'phone'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page, 'empty')
    await page.goto('/#/stats/atc?range=days90')
    await expect(page.getByText('No Around the Clock in the last 90 days')).toBeVisible({ timeout: 20_000 })
    await shot(page, `stats/stats-atc-empty-${size}.png`)
    await ctx.close()
  }
})

// One game played and not finished: the finish tiles say why they are empty, and the chart's
// caption counts the targets it averages instead of "0 games".
test('stats atc unfinished game', async ({ browser }) => {
  const targets = (FILLED.targets as { target: number }[]).map(t => ({
    target: t.target,
    darts: t.target === 1 ? 5 : null,
    tries: t.target === 1 ? 1 : 0,
  }))
  const OPEN = {
    ...FILLED,
    games: 1,
    finished: 0,
    bestFinish: null,
    averageFinish: null,
    darts: 5,
    hits: 1,
    streak: null,
    targets,
    overall: 5,
    finishes: [],
    bestGame: [],
    misses: { left: 1, right: 1, other: 2 },
    insights: [],
  }
  for (const [view, size] of [
    [VIEW.desktop, 'desktop'],
    [VIEW.phone, 'phone'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await mockStatsModes(page, { atc: 1 })
    await page.route('**/api/stats/atc*', route => route.fulfill({ json: OPEN }))
    await page.goto('/#/stats/atc')
    await expect(page.getByText('Average over 1 target reached')).toBeVisible({ timeout: 20_000 })
    await shot(page, `atc-stats-fix/after-${size}.png`)
    await ctx.close()
  }
})
