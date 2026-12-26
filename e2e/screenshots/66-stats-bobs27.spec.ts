import fs from 'fs'
import { test, expect, type Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'
import { mockStatsModes } from './statsModes.js'

// Stats' Bob's 27 page (Stats-Bobs27.dc.html) as Admin sees it (stats.enabled is on for admins), its
// numbers mocked with the artboard's (stats-bobs27.json), and with nothing played in the period.

const FILLED = JSON.parse(fs.readFileSync(new URL('./stats-bobs27.json', import.meta.url), 'utf8')) as Record<string, unknown>
const EMPTY = {
  ...FILLED,
  games: 0,
  average: null,
  best: null,
  hits: 0,
  darts: 0,
  scores: [],
  doubles: [],
  bestDouble: null,
  ends: { finished: 0, out: (FILLED.ends as { out: { from: number; to: number }[] }).out.map(b => ({ ...b, games: 0 })) },
  bestGame: null,
  insights: [],
}

async function mock(page: Page, answer: 'filled' | 'empty') {
  await mockStatsModes(page, { bobs27: answer === 'filled' ? 7 : 0 })
  await page.route('**/api/stats/bobs27*', route => route.fulfill({ json: answer === 'filled' ? FILLED : EMPTY }))
}

test('stats bobs27 page', async ({ browser }) => {
  for (const [view, file] of [
    [{ ...VIEW.wide, height: 1100 }, 'stats/stats-bobs27-desktop.png'],
    [{ ...VIEW.tabletPortrait, height: 2300 }, 'stats/stats-bobs27-tablet.png'],
    [{ ...VIEW.phone, height: 2200 }, 'stats/stats-bobs27-phone.png'],
    [{ ...VIEW.smallPhone, height: 2300 }, 'stats/stats-bobs27-phone-360.png'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page, 'filled')
    await page.goto('/#/stats/bobs27')
    // The page's code loads on demand: slow on a busy machine
    await expect(page.getByRole('heading', { name: 'Did you know?' })).toBeVisible({ timeout: 20_000 })
    await shot(page, file)
    await ctx.close()
  }
})

test('stats bobs27 empty', async ({ browser }) => {
  for (const [view, size] of [
    [VIEW.desktop, 'desktop'],
    [VIEW.phone, 'phone'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page, 'empty')
    await page.goto('/#/stats/bobs27?range=days90')
    await expect(page.getByText("No Bob's 27 in the last 90 days")).toBeVisible({ timeout: 20_000 })
    await shot(page, `stats/stats-bobs27-empty-${size}.png`)
    await ctx.close()
  }
})
