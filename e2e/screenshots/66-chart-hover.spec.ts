import { test, expect } from '@playwright/test'
import { VIEW, docPath, open } from './helpers.js'

// A line chart's hover dots, on the admin Activity page's Users online card; docs/charts/hover-<size>.png.
// CHART_SHOTS=before names them hover-before-<size>.png, taken on the code before the fix.
const tag = process.env.CHART_SHOTS === 'before' ? 'hover-before' : 'hover'
const DAYS = 30

const online = {
  now: 12,
  nowInGame: 4,
  generatedAt: '2026-12-21T19:42:10.000Z',
  peak: { online: 41, at: '2026-12-19T20:41:00.000Z' },
  peakInGame: { inGame: 17, at: '2026-12-19T20:41:00.000Z' },
  buckets: Array.from({ length: DAYS }, (_, i) => {
    const max = Math.round(24 + 10 * Math.sin(i / 2.5) + (i % 7 >= 5 ? 8 : 0))
    return {
      at: new Date(Date.UTC(2026, 11, 21) - (DAYS - 1 - i) * 86_400_000).toISOString(),
      samples: 1440,
      onlineMin: 2,
      onlineAvg: Math.round(max / 2),
      onlineMax: max,
      inGameAvg: Math.round(max / 5),
      inGameMax: Math.round(max / 2.5),
    }
  }),
}

for (const [name, view] of [
  ['desktop', VIEW.wide],
  ['phone', VIEW.phone],
] as const) {
  test(`hover dots on a line chart, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await page.route('**/api/admin/activity?*', r => r.fulfill({ status: 500, json: { error: 'internal' } }))
    await page.route('**/api/admin/activity/online?*', r => r.fulfill({ json: online }))
    await page.goto('/#/admin/activity')
    const card = page.getByRole('region', { name: 'Users online' })
    // Days, the same on the code before and after the hourly toggle
    const day = card.getByRole('button', { name: 'Day', exact: true })
    if (await day.isVisible()) await day.click()
    const chart = card.getByRole('img', { name: /^Users online and playing per day/ })
    await expect(chart).toBeVisible()
    const box = (await chart.boundingBox())!
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.4)
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4, { steps: 5 })
    await expect(page.locator('.chart-tooltip')).toBeVisible()
    await card.screenshot({ path: docPath(`charts/${tag}-${name}.png`), animations: 'disabled' })
    await ctx.close()
  })
}
