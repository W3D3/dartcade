import fs from 'fs'
import { test, expect, type Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'
import { mockStatsModes } from './statsModes.js'

// Stats' Higher Lower page (Stats-HiLo.dc.html) as Admin sees it (stats.enabled is on for admins), its
// numbers mocked with the artboard's (stats-hilo.json), and with nothing played in the period.

const FILLED = JSON.parse(fs.readFileSync(new URL('./stats-hilo.json', import.meta.url), 'utf8')) as Record<string, unknown>
const EMPTY = {
  ...FILLED,
  games: 0,
  wins: 0,
  contested: 0,
  averagePlace: null,
  seats: null,
  visits: 0,
  survived: 0,
  longestRun: 0,
  lives: { between: 0, miss: 0, near: 0 },
  scores: [],
  usual: null,
  rounds: [],
  insights: [],
}

async function mock(page: Page, answer: 'filled' | 'empty') {
  await mockStatsModes(page, { hilo: answer === 'filled' ? 11 : 0 })
  await page.route('**/api/stats/hilo*', route => route.fulfill({ json: answer === 'filled' ? FILLED : EMPTY }))
}

test('stats hilo page', async ({ browser }) => {
  for (const [view, file] of [
    [{ ...VIEW.wide, height: 1100 }, 'stats/stats-hilo-desktop.png'],
    [{ ...VIEW.tabletPortrait, height: 2300 }, 'stats/stats-hilo-tablet.png'],
    [{ ...VIEW.phone, height: 2200 }, 'stats/stats-hilo-phone.png'],
    [{ ...VIEW.smallPhone, height: 2300 }, 'stats/stats-hilo-phone-360.png'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page, 'filled')
    await page.goto('/#/stats/hilo')
    // The page's code loads on demand: slow on a busy machine
    await expect(page.getByRole('heading', { name: 'Did you know?' })).toBeVisible({ timeout: 20_000 })
    await shot(page, file)
    await ctx.close()
  }
})

test('stats hilo empty', async ({ browser }) => {
  for (const [view, size] of [
    [VIEW.desktop, 'desktop'],
    [VIEW.phone, 'phone'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page, 'empty')
    await page.goto('/#/stats/hilo?range=days90')
    await expect(page.getByText('No Higher Lower in the last 90 days')).toBeVisible({ timeout: 20_000 })
    await shot(page, `stats/stats-hilo-empty-${size}.png`)
    await ctx.close()
  }
})
