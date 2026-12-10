import { test, expect } from '@playwright/test'
import { VIEW, open, shot, hostLobby, leaveLobby, addBot, startLobbyGame, endGame } from './helpers.js'
import { TIMEOUT } from '../fixtures/timeouts.js'

// A bot in Minigolf: the lobby with a bot seated (Add bot), and a hole after the bot putted.
// MINIGOLF_BOT_SHOTS=before takes the lobby without a bot, for the code before (no Add bot for
// Minigolf there).
const before = process.env.MINIGOLF_BOT_SHOTS === 'before'
const suffix = before ? '-before' : ''

test('a bot in a minigolf lobby', async ({ browser }) => {
  test.setTimeout(120_000)
  const michael = await open(browser, 'michael', VIEW.wide)
  const lobby = await hostLobby(michael.page, 'Practice', { gameId: 'minigolf', config: {} })
  if (!before) await addBot(michael.page, lobby, 15)
  await michael.page.goto('/#/lobby')
  await expect(michael.page.locator('main').getByText('Practice').first()).toBeVisible()
  if (!before) await expect(michael.page.getByRole('button', { name: 'Add bot' })).toBeVisible()
  await shot(michael.page, `bots/minigolf-lobby-desktop${suffix}.png`, { fullPage: true })
  await leaveLobby(michael.page)
  await michael.ctx.close()
})

test('a minigolf hole after a bot putted', async ({ browser }) => {
  test.skip(before, 'no bots before')
  test.setTimeout(300_000)
  const michael = await open(browser, 'michael', VIEW.wide)
  const lobby = await hostLobby(michael.page, 'Practice', { gameId: 'minigolf', config: {} })
  await addBot(michael.page, lobby, 15, 'fast')
  await startLobbyGame(michael.page, lobby)
  await expect(michael.page.locator('[data-testid=hole-3d] canvas')).toBeVisible({ timeout: TIMEOUT.long })
  // Michael putts: a dart in the 20, halfway out; then the bot's turn
  const board = michael.page.locator('[aria-label="Dartboard"]')
  const box = (await board.boundingBox())!
  await michael.page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.3)
  await michael.page.getByRole('button', { name: 'Shoot' }).click()
  await expect(michael.page.getByTestId('minigolf-player').nth(1)).toContainText('Putting', { timeout: 40_000 })
  // The bot's tries and its takeout, then the ball rolls and Michael is up again
  await expect(michael.page.getByTestId('minigolf-player').nth(0)).toContainText('Putting', { timeout: 60_000 })
  await shot(michael.page, 'bots/minigolf-match-desktop.png', { settle: 4000 })
  await endGame(michael.page)
  await leaveLobby(michael.page)
  await michael.ctx.close()
})
