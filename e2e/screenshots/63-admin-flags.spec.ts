import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The flag filter in two levels: broad features on top, a feature's parts only once it is chosen.
test('admin flags: two-level filter', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.desktop)
  await page.goto('/#/admin/flags')
  await expect(page.getByRole('group', { name: 'Filter by feature' })).toBeVisible()
  await expect(page.getByRole('group', { name: /^Filter gamemode/ })).toHaveCount(0)
  await shot(page, 'admin-flags/after-desktop.png')

  await page
    .getByRole('group', { name: 'Filter by feature' })
    .getByRole('button', { name: /^gamemode/ })
    .click()
  await expect(page.getByRole('group', { name: 'Filter gamemode by part' })).toBeVisible()
  await page.getByRole('group', { name: 'Filter gamemode by part' }).getByRole('button', { name: /^hilo/ }).click()
  await expect(page).toHaveURL(/group=gamemode&sub=hilo/)
  await shot(page, 'admin-flags/after-desktop-sub.png')
  await ctx.close()

  const phone = await open(browser, 'admin', VIEW.phone)
  await phone.page.goto('/#/admin/flags?group=gamemode')
  await expect(phone.page.getByRole('group', { name: 'Filter gamemode by part' })).toBeVisible()
  await shot(phone.page, 'admin-flags/after-phone.png')
  await phone.ctx.close()
})
