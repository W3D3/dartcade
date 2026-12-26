import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// Progress' tab bar: the current tab is the only one marked, and each tab has an icon.

test('progress tabs', async ({ browser }) => {
  for (const [view, size] of [
    [VIEW.desktop, 'desktop'],
    [VIEW.phone, 'phone'],
  ] as const) {
    for (const [path, name, file] of [
      ['/progress', 'Overview', 'overview'],
      ['/progress/rewards', 'Rewards', 'rewards'],
      ['/progress/achievements', 'Achievements', 'achievements'],
    ] as const) {
      const { ctx, page } = await open(browser, 'admin', view)
      await page.goto(`/#${path}`)
      const nav = page.getByRole('navigation', { name: 'Progress' })
      await expect(nav.locator('a[aria-current="page"]')).toHaveText(new RegExp(name), { timeout: 20_000 })
      await expect(nav.locator('a[aria-current="page"]')).toHaveCount(1)
      await expect(nav.locator('a svg')).toHaveCount(3)
      await shot(page, `progress-tabs/${file}-${size}.png`)
      await ctx.close()
    }
  }
})
