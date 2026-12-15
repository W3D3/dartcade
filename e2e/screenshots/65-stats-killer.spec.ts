import fs from 'fs'
import { test, expect, type Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'
import { mockStatsModes } from './statsModes.js'

// Stats' Killer page (Stats-Killer.dc.html) as Admin sees it (stats.enabled is on for admins), its
// numbers mocked with the artboard's (stats-killer.json), and with nothing played in the period.

const FILLED = JSON.parse(fs.readFileSync(new URL('./stats-killer.json', import.meta.url), 'utf8')) as Record<string, unknown>
const EMPTY = {
  ...FILLED,
  games: 0,
  wins: 0,
  contested: 0,
  livesTaken: 0,
  killerDarts: null,
  fastestKiller: null,
  ownHits: 0,
  numbers: [],
  victims: [],
  killerGames: [],
  insights: [],
}

async function mock(page: Page, answer: 'filled' | 'empty') {
  await mockStatsModes(page, { killer: answer === 'filled' ? 8 : 0 })
  await page.route('**/api/stats/killer*', route => route.fulfill({ json: answer === 'filled' ? FILLED : EMPTY }))
}

test('stats killer page', async ({ browser }) => {
  for (const [view, file] of [
    [{ ...VIEW.wide, height: 1100 }, 'stats/stats-killer-desktop.png'],
    [{ ...VIEW.tabletPortrait, height: 2300 }, 'stats/stats-killer-tablet.png'],
    [{ ...VIEW.phone, height: 2200 }, 'stats/stats-killer-phone.png'],
    [{ ...VIEW.smallPhone, height: 2300 }, 'stats/stats-killer-phone-360.png'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page, 'filled')
    await page.goto('/#/stats/killer')
    // The page's code loads on demand: slow on a busy machine
    await expect(page.getByRole('heading', { name: 'Did you know?' })).toBeVisible({ timeout: 20_000 })
    await shot(page, file)
    await ctx.close()
  }
})

test('stats killer empty', async ({ browser }) => {
  for (const [view, size] of [
    [VIEW.desktop, 'desktop'],
    [VIEW.phone, 'phone'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page, 'empty')
    await page.goto('/#/stats/killer?range=days90')
    await expect(page.getByText('No Killer in the last 90 days')).toBeVisible({ timeout: 20_000 })
    await shot(page, `stats/stats-killer-empty-${size}.png`)
    await ctx.close()
  }
})
