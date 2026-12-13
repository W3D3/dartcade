import { test, expect } from '@playwright/test'
import { VIEW, open, shot, hostLobby, addGuest, X01, startLobbyGame, endGame, entryMode } from './helpers.js'

// HINT_SHOTS=before writes the same scene as *-before.png, for the old code
const suffix = process.env.HINT_SHOTS === 'before' ? '-before' : ''

test('before opening under double in, the route starts on a double', async ({ browser }) => {
  const phil = await open(browser, 'phil', VIEW.desktop)
  const lobby = await hostLobby(phil.page, 'Check-in', X01({ startScore: 101, inMode: 'double' }))
  await addGuest(phil.page, lobby, 'Sarah')
  await startLobbyGame(phil.page, lobby)
  await entryMode(phil.page, 'Board')
  await expect(phil.page.getByText('101').first()).toBeVisible()
  await shot(phil.page, `checkout-hints/double-in-desktop${suffix}.png`)
  await endGame(phil.page)
  await phil.ctx.close()
})
