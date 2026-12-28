import { test, expect, type Page } from '@playwright/test'

// A new login has the "Connect your board" card, the tallest the side nav gets: the lobby and
// account row at its foot must still be in the viewport, the middle zone scrolling instead.

async function newLogin(page: Page) {
  const stamp = Date.now()
  await page.goto('/#/register')
  await page.fill('#reg-name', `fits-${stamp.toString(36)}`)
  await page.fill('#reg-email', `e2e-fits-${stamp}@test.local`)
  await page.fill('#reg-password', 'TestPass1!')
  await page.getByRole('checkbox').click()
  await page.click('button[type="submit"]')
  await page.waitForURL('**/#/')
  await expect(page.getByRole('complementary', { name: 'Connect a board' })).toBeVisible()
}

const account = (page: Page) =>
  page
    .getByRole('button', { name: /^Account: / })
    .locator('visible=true')
    .first()

async function expectInView(page: Page, height: number) {
  await expect(account(page)).toBeVisible()
  const box = (await account(page).boundingBox())!
  expect(box.y, `account row top at ${height}`).toBeGreaterThanOrEqual(0)
  expect(box.y + box.height, `account row bottom at ${height}`).toBeLessThanOrEqual(height)
}

test('the account row stays in view at every height, expanded and folded', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await newLogin(page)
  for (const height of [600, 700, 800, 900, 1080]) {
    await page.setViewportSize({ width: 1440, height: height })
    await expectInView(page, height)
  }
  await page.setViewportSize({ width: 1440, height: 600 })
  const scroller = page.locator('nav[aria-label="Main"]:visible .overflow-y-auto')
  expect(await scroller.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true)

  // The folded rail too (one login: sign-ups are rate limited)
  await page.getByRole('button', { name: 'Collapse sidebar' }).click()
  await expectInView(page, 600)
})
