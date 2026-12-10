import { test, expect } from '@playwright/test'
import { VIEW, open, shot, hostLobby, leaveLobby, addBot, startLobbyGame, endGame, dart } from './helpers.js'

// Bots in Around the Clock, 121 Checkout, Catch 40, Higher Lower and Shanghai: the lobby with a bot
// seated (Add bot, Bot speed), and a Shanghai visit thrown by one. BOT_SHOTS=before takes the
// lobbies without a bot, for the code before them (no Add bot there).
const before = process.env.BOT_SHOTS === 'before'
const MODES = [
  ['atc', 'ATC'],
  ['p121', '121'],
  ['catch40', 'Catch 40'],
  ['hilo', 'Higher Lower'],
  ['shanghai', 'Shanghai'],
] as const

for (const [view, name] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`a bot in each classic mode's lobby: ${name}`, async ({ browser }) => {
    test.setTimeout(300_000)
    const michael = await open(browser, 'michael', view)
    for (const [gameId, title] of name === 'phone' ? MODES.slice(-1) : MODES) {
      const suffix = `${gameId}-${name}${before ? '-before' : ''}.png`
      const lobby = await hostLobby(michael.page, 'Practice', { gameId, config: {} })
      if (!before) await addBot(michael.page, lobby, 10)
      await michael.page.goto('/#/lobby')
      await expect(michael.page.locator('main').getByText('Practice').first()).toBeVisible()
      if (!before) await expect(michael.page.getByRole('button', { name: 'Add bot' })).toBeVisible()
      await shot(michael.page, `bots/classic-lobby-${suffix}`, { fullPage: true })
      // The Play page: the mode's settings, with Bot speed while a bot is in the lobby
      await michael.page.goto('/#/play')
      // The lobby's game is picked already; a click on its card would close the panel
      const card = michael.page
        .locator('main')
        .getByRole('button', { name: new RegExp(`^${title}(:|$)`) })
        .first()
      if ((await card.getAttribute('aria-pressed')) !== 'true') await card.click()
      if (!before) await expect(michael.page.locator('main').getByText('Bot speed').first()).toBeVisible()
      await shot(michael.page, `bots/classic-settings-${suffix}`)
      await leaveLobby(michael.page)
    }
    await michael.ctx.close()
  })
}

test('a Shanghai visit thrown by a bot', async ({ browser }) => {
  test.skip(before, 'no bots before')
  test.setTimeout(120_000)
  const michael = await open(browser, 'michael', VIEW.wide)
  const lobby = await hostLobby(michael.page, 'Practice', { gameId: 'shanghai', config: { botSpeed: 'fast' } })
  await addBot(michael.page, lobby, 15)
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
