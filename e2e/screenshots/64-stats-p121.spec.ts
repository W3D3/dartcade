import fs from 'fs'
import { test, expect, type Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'
import { mockStatsModes } from './statsModes.js'

// Stats' 121 Checkout page (Stats-121.dc.html) as Admin sees it (stats.enabled is on for admins), its
// numbers mocked with the artboard's (stats-p121.json), and with nothing played in the period.

const FILLED = JSON.parse(fs.readFileSync(new URL('./stats-p121.json', import.meta.url), 'utf8')) as Record<string, unknown>
const EMPTY = {
  ...FILLED,
  games: 0,
  tries: 0,
  made: 0,
  highest: null,
  dartsPerCheckout: null,
  bestRun: null,
  sessions: [],
  bands: [],
  darts: [],
  doubles: [],
  insights: [],
}

async function mock(page: Page, answer: 'filled' | 'empty') {
  await mockStatsModes(page, { p121: answer === 'filled' ? 14 : 0 })
  await page.route('**/api/stats/p121*', route => route.fulfill({ json: answer === 'filled' ? FILLED : EMPTY }))
}

test('stats p121 page', async ({ browser }) => {
  for (const [view, file] of [
    [{ ...VIEW.wide, height: 1100 }, 'stats/stats-p121-desktop.png'],
    [{ ...VIEW.tabletPortrait, height: 2300 }, 'stats/stats-p121-tablet.png'],
    [{ ...VIEW.phone, height: 2200 }, 'stats/stats-p121-phone.png'],
    [{ ...VIEW.smallPhone, height: 2300 }, 'stats/stats-p121-phone-360.png'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page, 'filled')
    await page.goto('/#/stats/p121')
    // The page's code loads on demand: slow on a busy machine
    await expect(page.getByRole('heading', { name: 'Did you know?' })).toBeVisible({ timeout: 20_000 })
    await shot(page, file)
    await ctx.close()
  }
})

test('stats p121 empty', async ({ browser }) => {
  for (const [view, size] of [
    [VIEW.desktop, 'desktop'],
    [VIEW.phone, 'phone'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page, 'empty')
    await page.goto('/#/stats/p121?range=days90')
    await expect(page.getByText('No 121 in the last 90 days')).toBeVisible({ timeout: 20_000 })
    await shot(page, `stats/stats-p121-empty-${size}.png`)
    await ctx.close()
  }
})
