import { test, expect } from '@playwright/test'
import { VIEW, addGuest, boardDart, dart, endActiveGames, entryMode, hostLobby, leaveLobby, open, shot, startLobbyGame } from './helpers.js'

// The Dungeons & Darts map vote (Vote · where next?): one dart per hero, shown as the hero's class icon on
// the board, then the turn order by distance to the bull. docs/dungeon-vote/vote-<size>.png;
// DUNGEON_SHOTS=before takes the same scene on main, as vote-before-<size>.png.
const BEFORE = process.env.DUNGEON_SHOTS === 'before'
const DUNGEON = { gameId: 'dungeon', config: { difficulty: 'easy', floors: 9 } }

for (const [view, name] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`the map vote, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await endActiveGames(page)
    await leaveLobby(page)
    const lobby = await hostLobby(page, "Admin's dungeon", DUNGEON)
    await addGuest(page, lobby, 'Lena')
    await addGuest(page, lobby, 'Max')
    await startLobbyGame(page, lobby)
    await expect(page.getByTestId('dungeon-party')).toBeVisible()
    for (const cls of ['brawler', 'archer', 'mage']) {
      await page
        .locator(`[data-class="${cls}"]`)
        .getByRole('button', { name: /^Pick for/ })
        .click()
    }
    await page.getByRole('button', { name: 'Start run' }).click()
    if (name === 'phone') await page.getByRole('button', { name: 'Enter darts by number' }).click()
    else await entryMode(page, 'Enter')
    for (let i = 0; i < 30 && !(await page.getByTestId('dungeon-map').isVisible()); i++) {
      for (const label of ['D19', 'D19', 'D19']) if (!(await page.getByTestId('dungeon-map').isVisible())) await dart(page, label)
      await page
        .getByRole('button', { name: /Next|Finish/ })
        .first()
        .click()
      await page.waitForTimeout(600)
    }
    await expect(page.getByTestId('dungeon-map')).toBeVisible()
    if (name === 'desktop') {
      await entryMode(page, 'Board')
      await boardDart(page, 'S11') // left, far from the bull
      if (!BEFORE) await expect(page.getByTestId('vote-marker')).toHaveCount(1)
      await page
        .getByRole('button', { name: /Next player/ })
        .first()
        .click()
      await boardDart(page, 'S6') // right, nearer
      await page.waitForTimeout(400)
      if (!BEFORE) {
        await expect(page.getByTestId('vote-marker')).toHaveCount(2)
        await expect(page.getByTestId('visit-row')).toHaveCount(0)
      }
    } else {
      await page.locator('[data-side="left"]').filter({ visible: true }).click()
      await page.waitForTimeout(400)
    }
    await shot(page, `dungeon-vote/vote-${BEFORE ? 'before-' : ''}${name}.png`)

    if (!BEFORE && name === 'desktop') {
      // The third hero closes the vote; the next room shows the order, closest first
      await page
        .getByRole('button', { name: /Next player/ })
        .first()
        .click()
      await boardDart(page, '25')
      await expect(page.getByTestId('turn-order')).toBeVisible()
      await shot(page, 'dungeon-vote/order-desktop.png')
    }
    await endActiveGames(page)
    await leaveLobby(page)
    await ctx.close()
  })
}
