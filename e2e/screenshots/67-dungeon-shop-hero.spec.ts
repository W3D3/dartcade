import { test, expect, type Page } from '@playwright/test'
import { VIEW, addGuest, endActiveGames, hostLobby, leaveLobby, mockLabAdmin, open, shot, startLobbyGame } from './helpers.js'

// Dungeon's shop (a hero who bought one shops on, Leave shop) as the animation lab shows it, and a hero's
// loadout as a modal; docs/dungeon/shop-<stage>-<size>.png, hero-<stage>-<size>.png. SHOP_SHOTS=before for the old code.
const STAGE = process.env.SHOP_SHOTS ?? 'after'

async function firstFight(page: Page): Promise<void> {
  await endActiveGames(page)
  await leaveLobby(page)
  const lobby = await hostLobby(page, "Admin's dungeon", { gameId: 'dungeon', config: { difficulty: 'easy', floors: 5 } })
  await addGuest(page, lobby, 'Lena')
  await startLobbyGame(page, lobby)
  await page
    .locator('[data-class="brawler"]')
    .getByRole('button', { name: /^Pick for/ })
    .click()
  await expect(page.getByText('Pick for Lena').first()).toBeVisible()
  await page
    .locator('[data-class="archer"]')
    .getByRole('button', { name: /^Pick for/ })
    .click()
  await page.getByRole('button', { name: 'Start run' }).click()
  // each hero votes for a fight if the map offers one
  for (let i = 0; i < 4 && !(await page.getByTestId('dungeon-battle').isVisible()); i++) {
    const cards = page.locator('[data-side]').filter({ visible: true })
    if (await cards.first().isVisible()) {
      await cards.first().click()
      await page
        .getByRole('button', { name: /Next|Finish/ })
        .first()
        .click()
    }
    await page.waitForTimeout(500)
  }
  await expect(page.getByTestId('dungeon-battle')).toBeVisible()
}

const SIZES = [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const

for (const [view, name] of SIZES) {
  test(`the shop (${name})`, async ({ browser }) => {
    const state = { entry: 'screen.shop', cast: { heroes: ['guardian', 'mage'], enemies: ['slime'] } }
    const { ctx, page } = await open(browser, null, view)
    await mockLabAdmin(page)
    await page.goto(`/#/admin/dungeon/animations?s=${Buffer.from(JSON.stringify(state)).toString('base64url')}`)
    await page.getByRole('checkbox', { name: 'Loop' }).check()
    await page.getByRole('button', { name: 'Replay' }).click()
    await expect(page.getByTestId('dungeon-treasure')).toBeVisible()
    await page.getByTestId('lab-stage').scrollIntoViewIfNeeded()
    await shot(page, `dungeon/shop-${STAGE}-${name}.png`)
    await ctx.close()
  })

  test(`a hero's loadout (${name})`, async ({ browser }) => {
    test.setTimeout(150_000)
    const { ctx, page } = await open(browser, 'admin', view)
    try {
      await firstFight(page)
      await page.locator('button[aria-label$="show loadout"]').first().click()
      await expect(page.getByTestId('hero-loadout')).toBeVisible()
      await shot(page, `dungeon/hero-${STAGE}-${name}.png`)
    } finally {
      await endActiveGames(page)
      await leaveLobby(page)
      await ctx.close()
    }
  })
}
