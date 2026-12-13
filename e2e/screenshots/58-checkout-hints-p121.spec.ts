import { test, expect } from '@playwright/test'
import { VIEW, open, shot, hostLobby, dart, startLobbyGame, endGame, entryMode } from './helpers.js'

// HINT_SHOTS=before writes the same scene as *-before.png, for the old code
const suffix = process.env.HINT_SHOTS === 'before' ? '-before' : ''

test('121 Checkout names the setup dart when no finish fits the darts left', async ({ browser }) => {
  const phil = await open(browser, 'phil', VIEW.desktop)
  const lobby = await hostLobby(phil.page, 'Checkout', { gameId: 'p121', config: {} })
  await startLobbyGame(phil.page, lobby)
  await entryMode(phil.page, 'Enter')
  await dart(phil.page, 'S1')
  await entryMode(phil.page, 'Board')
  await expect(phil.page.getByText('120').first()).toBeVisible()
  await shot(phil.page, `checkout-hints/p121-setup-desktop${suffix}.png`)
  await endGame(phil.page)
  await phil.ctx.close()
})

test("121 Checkout tips no setup on a try's last dart: no visit follows it", async ({ browser }) => {
  const phil = await open(browser, 'phil', VIEW.desktop)
  const lobby = await hostLobby(phil.page, 'Last dart', { gameId: 'p121', config: {} })
  await startLobbyGame(phil.page, lobby)
  await entryMode(phil.page, 'Enter')
  for (let v = 0; v < 2; v++) {
    for (const d of ['S1', 'S1', 'S1']) await dart(phil.page, d)
    await phil.page.getByRole('button', { name: 'Next visit' }).click()
  }
  for (const d of ['S1', 'S1']) await dart(phil.page, d)
  await entryMode(phil.page, 'Board')
  await expect(phil.page.getByText('113').first()).toBeVisible()
  await shot(phil.page, `checkout-hints/p121-last-dart-desktop${suffix}.png`)
  await endGame(phil.page)
  await phil.ctx.close()
})
