import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The Supporter badge end to end on the stack: an admin gives it to Luke, Luke wears it, his card shows it.
test('supporter badge', async ({ browser }) => {
  const admin = await open(browser, 'admin', VIEW.wide)
  await admin.page.goto('/#/admin/users?q=luke')
  await admin.page
    .getByRole('button', { name: /^Activity of luke/i })
    .first()
    .click()
  await admin.page.getByRole('button', { name: 'Give supporter badge' }).click()
  await admin.page.getByPlaceholder(/Where they donated/).fill('Ko-fi, 19 Dec')
  await shot(admin.page, 'supporter/admin-give-desktop.png')
  await admin.page.getByRole('button', { name: 'Give badge' }).click()
  await expect(admin.page.getByRole('button', { name: 'Take back badge' })).toBeVisible()
  await shot(admin.page, 'supporter/admin-row-desktop.png')
  await admin.ctx.close()

  for (const [name, view] of [
    ['desktop', VIEW.wide],
    ['phone', VIEW.phone],
  ] as const) {
    const { ctx, page } = await open(browser, 'luke', view)
    await page.goto('/#/profile/customise/badge')
    await page.getByRole('button', { name: /^Supporter/ }).click()
    await shot(page, `supporter/customise-${name}.png`)
    await page.getByRole('button', { name: 'Save' }).first().click()
    await expect(page).toHaveURL(/#\/profile$/)
    await expect(page.getByText('Supporter', { exact: true }).first()).toBeVisible()
    await shot(page, `supporter/profile-${name}.png`)
    await ctx.close()
  }
})
