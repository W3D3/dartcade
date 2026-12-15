import fs from 'fs'
import { test, expect, type Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// Stats' Cricket page (Stats-Cricket.dc.html) as Admin sees it (stats.enabled is on for admins), its
// numbers mocked with the artboard's (stats-cricket.json), and with nothing played in the period.

const FILLED = JSON.parse(fs.readFileSync(new URL('./stats-cricket.json', import.meta.url), 'utf8')) as Record<string, unknown>
const EMPTY = { ...FILLED, games: 0, wins: 0, contested: 0, mpr: null, bestLeg: null, fivePlus: 0, legs: [], rounds: [], insights: [] }
const modes = (cricket: number) => ({
  range: 'days30',
  modes: [
    { mode: 'x01', games: 12 },
    { mode: 'cricket', games: cricket },
  ],
})

async function mock(page: Page, answer: 'filled' | 'empty') {
  await page.route('**/api/stats/modes*', route => route.fulfill({ json: modes(answer === 'filled' ? 9 : 0) }))
  await page.route('**/api/stats/cricket*', route => route.fulfill({ json: answer === 'filled' ? FILLED : EMPTY }))
}

test('stats cricket page', async ({ browser }) => {
  for (const [view, file] of [
    [{ ...VIEW.wide, height: 1100 }, 'stats/stats-cricket-desktop.png'],
    [{ ...VIEW.tabletPortrait, height: 2300 }, 'stats/stats-cricket-tablet.png'],
    [{ ...VIEW.phone, height: 2200 }, 'stats/stats-cricket-phone.png'],
    [{ ...VIEW.smallPhone, height: 2300 }, 'stats/stats-cricket-phone-360.png'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page, 'filled')
    await page.goto('/#/stats/cricket')
    // The page's code loads on demand: slow on a busy machine
    await expect(page.getByRole('heading', { name: 'Did you know?' })).toBeVisible({ timeout: 20_000 })
    await shot(page, file)
    await ctx.close()
  }
})

test('stats cricket empty', async ({ browser }) => {
  for (const [view, size] of [
    [VIEW.desktop, 'desktop'],
    [VIEW.phone, 'phone'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page, 'empty')
    await page.goto('/#/stats/cricket?range=days90')
    await expect(page.getByText('No Cricket in the last 90 days')).toBeVisible({ timeout: 20_000 })
    await shot(page, `stats/stats-cricket-empty-${size}.png`)
    await ctx.close()
  }
})
