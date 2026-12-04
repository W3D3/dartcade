import { test, expect } from '@playwright/test'
import { VIEW, addGuest, endActiveGames, hostLobby, leaveLobby, open, shot, startLobbyGame } from './helpers.js'

// Dungeon's battle board marks the front enemy's weak, strong and immune segments (behind
// gamemode.dungeon.enabled, on for admins); docs/dungeon-weakness/battle-<size>.png.
const VIEWS = [
  [VIEW.desktop, 'desktop'],
  [VIEW.phone, 'phone'],
] as const

for (const [view, name] of VIEWS) {
  test(`the battle board marks the front enemy's defences (${name})`, async ({ browser }) => {
    test.setTimeout(120_000)
    const { ctx, page } = await open(browser, 'admin', view)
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
    // Walk to the first fight: each hero votes for a fight if the map offers one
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
    const marks = page.getByTestId('defence-segment')
    await expect(marks.first()).toBeVisible()
    await expect(page.getByTestId('defence-legend')).toBeVisible()
    await page.getByTestId('defence-overlay').scrollIntoViewIfNeeded()
    await shot(page, `dungeon-weakness/battle-${name}.png`)
    await endActiveGames(page)
    await leaveLobby(page)
    await ctx.close()
  })
}
