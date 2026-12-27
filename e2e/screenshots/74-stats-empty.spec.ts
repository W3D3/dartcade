import fs from 'fs'
import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'
import { mockStatsModes } from './statsModes.js'

// Stats' empty state (icon beside the title, a Play button, Show all time) for a mode with nothing played in the period.

const FILLED = JSON.parse(fs.readFileSync(new URL('./stats-hilo.json', import.meta.url), 'utf8')) as Record<string, unknown>

test('stats empty state', async ({ browser }) => {
  for (const [view, size] of [
    [VIEW.desktop, 'desktop'],
    [VIEW.phone, 'phone'],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await mockStatsModes(page, { hilo: 0 })
    await page.route('**/api/stats/hilo*', route =>
      route.fulfill({ json: { ...FILLED, games: 0, wins: 0, seats: null, scores: [], rounds: [], insights: [] } }),
    )
    await page.goto('/#/stats/hilo?range=days90')
    await expect(page.getByText('No Higher Lower in the last 90 days')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('link', { name: 'Play Higher Lower' })).toHaveAttribute('href', '#/play/hilo')
    await shot(page, `stats-empty/stats-empty-${size}.png`)
    await ctx.close()
  }
})
