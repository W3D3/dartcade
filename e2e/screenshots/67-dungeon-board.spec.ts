import { test, expect, type Page } from '@playwright/test'
import { VIEW, addGuest, api, boardDart, docPath, endActiveGames, hostLobby, leaveLobby, open, shot, startLobbyGame } from './helpers.js'

// Dungeon's battle board: segment items shade their number, two marked neighbours share one wire, and the
// darts stay on top of every mark; docs/dungeon/board-<stage>-<size>.png. BOARD_SHOTS=before for the old code.
const STAGE = process.env.BOARD_SHOTS ?? 'after'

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
  test(`the battle board's marks under the darts (${name})`, async ({ browser }) => {
    test.setTimeout(150_000)
    const { ctx, page } = await open(browser, 'admin', view)
    // two segment items on the board from the start of the run
    await api(page).put('/api/admin/dungeon/content/segments', {
      items: {},
      board: [
        { number: 20, item: 'whetstoneRune' },
        { number: 1, item: 'stoneWall' },
      ],
    })
    try {
      await firstFight(page)
      // darts beside the item numbers, so the shading shows next to the lit segments
      for (const d of ['S5', 'S18']) await boardDart(page, d)
      await expect(page.getByTestId('lit-segment')).toHaveCount(2)
      await page.getByTestId('defence-overlay').scrollIntoViewIfNeeded()
      await shot(page, `dungeon/board-${STAGE}-${name}.png`, { settle: 3500 })
      if (name === 'desktop')
        await page.getByRole('application', { name: 'Dartboard' }).screenshot({ path: docPath(`dungeon/board-zoom-${STAGE}.png`) })
    } finally {
      await api(page).put('/api/admin/dungeon/content/segments', { items: {}, board: [] })
      await endActiveGames(page)
      await leaveLobby(page)
      await ctx.close()
    }
  })
}
