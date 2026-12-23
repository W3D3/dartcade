import { test, expect, type Page } from '@playwright/test'
import { VIEW, addGuest, endActiveGames, hostLobby, leaveLobby, open, shot, startLobbyGame } from './helpers.js'

// Dungeon's battle header and tooltips: the floor label with its spaces (wide and phone) and an enemy's
// HP tooltip; docs/dungeon/tips-<what>-<stage>-<size>.png. TIPS_SHOTS=before for the old code.
const STAGE = process.env.TIPS_SHOTS ?? 'after'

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

for (const [view, name] of [
  [VIEW.desktop, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`the floor label and the HP tooltips (${name})`, async ({ browser }) => {
    test.setTimeout(150_000)
    const { ctx, page } = await open(browser, 'admin', view)
    try {
      await firstFight(page)
      await shot(page, `dungeon/tips-header-${STAGE}-${name}.png`)
      if (name === 'desktop') {
        const hp = page.getByTestId('enemy').first().locator('button[aria-describedby]').first()
        await hp.hover()
        await expect(page.getByTestId('dg-tip')).toBeVisible()
        await shot(page, `dungeon/tips-enemy-hp-${STAGE}-${name}.png`, { keepPointer: true })
      }
    } finally {
      await endActiveGames(page)
      await leaveLobby(page)
      await ctx.close()
    }
  })
}
