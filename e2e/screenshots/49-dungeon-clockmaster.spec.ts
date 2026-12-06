import { test, expect, type Page } from '@playwright/test'
import { CODE_ENEMIES } from '../../backend/src/shared/dungeon/content/overrides.js'
import { VIEW, addGuest, api, boardDart, endActiveGames, hostLobby, leaveLobby, open, shot, startLobbyGame } from './helpers.js'

// The Clockmaster (an elite) on the battle screen: its clock on the 1 (weak 1, immune 20 and 18), the
// clock moved by two hits (S1 to 2, D2 to 4, two streak pips), and stunned by the third (S4): the plate's
// stun and the Stunned telegraph. docs/dungeon-clockmaster/<scene>-<size>.png. To meet it on the first
// floor, an admin override puts it into fight rooms there for the scene (the code keeps it an elite).
const VIEWS = [
  [VIEW.desktop, 'desktop'],
  [VIEW.phone, 'phone'],
] as const

// Ending a game needs the wide header's End button: reset at a desktop size, then back to the scene's
async function reset(page: Page, view: { width: number; height: number }): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 })
  await endActiveGames(page)
  await leaveLobby(page)
  await page.setViewportSize({ width: view.width, height: view.height })
}

async function intoBattle(page: Page): Promise<void> {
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
  for (let i = 0; i < 6 && !(await page.getByTestId('dungeon-battle').isVisible()); i++) {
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

for (const [view, name] of VIEWS) {
  test(`the Clockmaster's clock and stun (${name})`, async ({ browser }) => {
    test.setTimeout(180_000)
    const { ctx, page } = await open(browser, 'admin', view)
    const http = api(page)
    const saved = (await http.get('/api/admin/dungeon/content/enemies')).saved ?? { enemies: {} }
    await http.put('/api/admin/dungeon/content/enemies', {
      enemies: { ...saved.enemies, clockmaster: { ...CODE_ENEMIES.clockmaster, appears: [{ room: 'fight', from: 1, weight: 10 }] } },
    })
    try {
      const front = page.locator('[data-testid="enemy"][data-front]')
      // The fight room draws from the code's encounters too: try again until the Clockmaster stands in front
      for (let tries = 0; ; tries++) {
        await reset(page, view)
        await intoBattle(page)
        if ((await front.textContent())?.includes('Clockmaster')) break
        expect(tries, 'a fight with the Clockmaster').toBeLessThan(6)
      }
      const pips = front.locator('[data-testid="streak"] [data-filled]')
      const legend = page.getByTestId('defence-legend')
      await expect(legend).toContainText('Weak: 1')
      await page.getByTestId('defence-overlay').scrollIntoViewIfNeeded()
      await shot(page, `dungeon-clockmaster/clock-start-${name}.png`)

      await boardDart(page, 'S1')
      await expect(pips).toHaveCount(1)
      await boardDart(page, 'D2')
      await expect(pips).toHaveCount(2)
      await expect(legend).toContainText('Weak: 4')
      await page.getByTestId('defence-overlay').scrollIntoViewIfNeeded()
      await shot(page, `dungeon-clockmaster/clock-moved-${name}.png`)

      await boardDart(page, 'S4')
      await expect(page.getByTestId('intent').filter({ hasText: 'Stunned' })).toBeVisible()
      await expect(pips).toHaveCount(0)
      await shot(page, `dungeon-clockmaster/stunned-${name}.png`)
    } finally {
      await http.put('/api/admin/dungeon/content/enemies', saved)
      await reset(page, view)
      await ctx.close()
    }
  })
}
