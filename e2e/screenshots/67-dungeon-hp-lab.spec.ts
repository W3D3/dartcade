import { test, expect } from '@playwright/test'
import { VIEW, docPath, mockLabAdmin, open } from './helpers.js'

// The enemy's HP bar while a dart is worked out, paused in the animation lab (no backend):
// docs/dungeon/hp-losing-after.png
test('the HP a dart is about to take, paused in the lab', async ({ browser }) => {
  const { ctx, page } = await open(browser, null, VIEW.desktop)
  await mockLabAdmin(page)
  await page.goto('/#/admin/dungeon/animations')
  await page.getByRole('button', { name: 'Pin Cushion + Piercing Sword' }).click()
  const losing = page.getByTestId('hp-losing').first()
  await expect(losing).toBeVisible({ timeout: 10_000 })
  await page.getByRole('button', { name: 'Pause' }).click()
  await page
    .getByTestId('enemy')
    .filter({ has: losing })
    .screenshot({ path: docPath('dungeon/hp-losing-after.png'), animations: 'disabled' })
  await ctx.close()
})
