import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The admin hub under its headings; docs/admin-hub/<who>-<size>.png. The moderator view is the admin's
// own account with /api/me answering that it is a moderator only.
for (const [size, view] of [
  ['desktop', { width: 1080, height: 1400, scale: 1 }],
  ['phone', { width: 390, height: 2000, scale: 1 }],
] as const) {
  test(`admin hub: ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await page.goto('/#/admin')
    await expect(page.getByRole('heading', { name: 'Insights' })).toBeVisible()
    await shot(page, `admin-hub/admin-${size}.png`)

    await page.route('**/api/me', async r => {
      const res = await r.fetch()
      const me = await res.json()
      await r.fulfill({ response: res, json: { ...me, isAdmin: false, isModerator: true } })
    })
    await page.setViewportSize({ width: view.width, height: size === 'phone' ? 700 : 500 })
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Moderation' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Insights' })).toHaveCount(0)
    await shot(page, `admin-hub/moderator-${size}.png`)
    await ctx.close()
  })
}
