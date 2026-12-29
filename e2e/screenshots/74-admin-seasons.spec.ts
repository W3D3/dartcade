import { test, expect } from '@playwright/test'
import { VIEW, open, openHash, shot } from './helpers.js'

// The admin Seasons page (no artboard; the admin pages' patterns): every season, and scheduling the next
test('admin seasons: the list and a new season with its track', async ({ browser }) => {
  test.setTimeout(180_000)
  for (const [view, name] of [
    [VIEW.wide, 'desktop'],
    [VIEW.phone, 'phone'],
  ] as const) {
    const admin = await open(browser, 'admin', view)
    await openHash(admin.page, '/admin/seasons')
    await expect(admin.page.getByRole('listitem', { name: /^Season 1:/ })).toBeVisible()
    await shot(admin.page, `seasons/admin-${name}.png`, { settle: 1000 })
    await admin.page.getByRole('button', { name: 'New season' }).click()
    await admin.page.getByLabel('Name').fill('Second season')
    await expect(admin.page.getByLabel('Track preview')).toBeVisible()
    await shot(admin.page, `seasons/admin-new-${name}.png`, { fullPage: true, settle: 1000 })
    await admin.ctx.close()
  }
})
