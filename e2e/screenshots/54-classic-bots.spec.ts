import { test, expect } from '@playwright/test'
import { VIEW, open, shot, hostLobby, leaveLobby, addBot, startLobbyGame, endGame, dart } from './helpers.js'

// Bots in Around the Clock, 121 Checkout, Catch 40, Higher Lower and Shanghai: the lobby with a bot
// seated (Add bot), and a Shanghai visit thrown by one. BOT_SHOTS=before takes the
// lobbies without a bot, for the code before them (no Add bot there).
const before = process.env.BOT_SHOTS === 'before'
const MODES = ['atc', 'p121', 'catch40', 'hilo', 'shanghai'] as const

for (const [view, name] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`a bot in each classic mode's lobby: ${name}`, async ({ browser }) => {
    test.setTimeout(300_000)
    const michael = await open(browser, 'michael', view)
    for (const gameId of name === 'phone' ? MODES.slice(-1) : MODES) {
      const suffix = `${gameId}-${name}${before ? '-before' : ''}.png`
      const lobby = await hostLobby(michael.page, 'Practice', { gameId, config: {} })
      if (!before) await addBot(michael.page, lobby, 10)
      await michael.page.goto('/#/lobby')
      await expect(michael.page.locator('main').getByText('Practice').first()).toBeVisible()
      if (!before) await expect(michael.page.getByRole('button', { name: 'Add bot' })).toBeVisible()
      await shot(michael.page, `bots/classic-lobby-${suffix}`, { fullPage: true })
      await leaveLobby(michael.page)
    }
    await michael.ctx.close()
  })
}

test('a Shanghai visit thrown by a bot', async ({ browser }) => {
  test.skip(before, 'no bots before')
  test.setTimeout(120_000)
  const michael = await open(browser, 'michael', VIEW.wide)
  const lobby = await hostLobby(michael.page, 'Practice', { gameId: 'shanghai', config: {} })
  await addBot(michael.page, lobby, 15, 'fast')
  await startLobbyGame(michael.page, lobby)
  for (const d of ['S1', 'T1', 'S1']) await dart(michael.page, d)
  await michael.page.getByRole('button', { name: 'Next player' }).click()
  // The bot's three darts and its takeout, then Michael is up in round 2
  await michael.page.waitForTimeout(6000)
  await shot(michael.page, 'bots/classic-match-shanghai-desktop.png')
  await endGame(michael.page)
  await leaveLobby(michael.page)
  await michael.ctx.close()
})
