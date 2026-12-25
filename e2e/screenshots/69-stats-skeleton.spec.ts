import { test, expect, type Page } from '@playwright/test'
import { VIEW, closeToasts, open, openHash, shot, userId, docPath, type View } from './helpers.js'

// The profile Stats tab while its answer is on the way (held until the scene lets it go), then loaded.
// The answer is mocked: the stack has no finished games. docs/stats-skeleton/<state>-<size>.png.

const tiles = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `t${i}`,
    label: ['Games won', 'Win rate', '3-dart average', '180s', 'Highest checkout', 'Checkout rate'][i],
    value: 10 + i,
    format: 'int',
  }))
const MODES = [
  { mode: 'x01', games: 50, tiles: tiles(6) },
  { mode: 'cricket', games: 18, tiles: tiles(4) },
]

for (const [size, view] of [
  ['desktop', VIEW.wide],
  ['phone', VIEW.phone],
] as [string, View][]) {
  test(`profile stats: skeleton, then the cards (${size})`, async ({ browser }) => {
    const { page, ctx } = await open(browser, 'admin', view)
    const id = await userId(page)
    let release!: () => void
    const gate = new Promise<void>(r => (release = r))
    await page.route('**/api/users/*/mode-stats', async route => {
      await gate
      await route.fulfill({ json: { modes: MODES } })
    })
    await openHash(page, `/profile/${id}/stats`)
    await expect(page.locator('[aria-label="Loading stats"]')).toBeVisible()
    await closeToasts(page)
    await page.waitForTimeout(700) // past the 150 ms delay
    await page.screenshot({ path: docPath(`stats-skeleton/skeleton-${size}.png`), animations: 'disabled', caret: 'hide' })
    release()
    await expect(page.getByRole('article', { name: 'X01 stats' })).toBeVisible()
    await shot(page as Page, `stats-skeleton/loaded-${size}.png`, { settle: 1000 })
    await ctx.close()
  })
}
