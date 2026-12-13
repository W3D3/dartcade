import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot, hostLobby, joinLobby, addGuest, X01, startLobbyGame, endGame, dart, entryMode, openHash } from './helpers.js'

// HINT_SHOTS=before writes the same scenes as *-before.png, for the old code
const suffix = process.env.HINT_SHOTS === 'before' ? '-before' : ''

async function visit(page: Page, darts: string[], done = true): Promise<void> {
  for (const d of darts) await dart(page, d)
  if (done) await page.getByRole('button', { name: 'Next player' }).click()
}

test('a waiting team on 169 shows its setup dart', async ({ browser }) => {
  const phil = await open(browser, 'phil', VIEW.desktop)
  const michael = await open(browser, 'michael', VIEW.desktop)
  // Team A Phil + Sarah, Team B Michael + Luke (a guest here)
  const lobby = await hostLobby(phil.page, 'Doubles', X01({ format: 'teams', startScore: 301 }))
  await joinLobby(michael.page, lobby)
  await addGuest(phil.page, lobby, 'Sarah')
  await addGuest(phil.page, lobby, 'Luke')
  const session = await startLobbyGame(phil.page, lobby)
  await openHash(michael.page, `/session/${session}`)
  for (const s of [phil, michael]) await entryMode(s.page, 'Enter')
  await visit(phil.page, ['T20', 'T20', 'T20'])
  await visit(michael.page, ['T20', 'T20', 'S12'])
  await visit(phil.page, ['S1'], false)
  await entryMode(phil.page, 'Board')
  await expect(phil.page.getByText('169').first()).toBeVisible()
  await shot(phil.page, `checkout-hints/team-setup-desktop${suffix}.png`)
  await endGame(phil.page)
  await phil.ctx.close()
  await michael.ctx.close()
})

test('a phone row names the setup dart of the player up next', async ({ browser }) => {
  const phil = await open(browser, 'phil', VIEW.phone)
  // Phil, Sarah and Tom on one phone: Phil leaves 169, then Tom throws and Phil is up next
  const lobby = await hostLobby(phil.page, 'Three', X01({ startScore: 301 }))
  await addGuest(phil.page, lobby, 'Sarah')
  await addGuest(phil.page, lobby, 'Tom')
  await startLobbyGame(phil.page, lobby)
  await entryMode(phil.page, 'Enter')
  await visit(phil.page, ['T20', 'T20', 'S12'])
  await visit(phil.page, ['S20', 'S20', 'S20'])
  await visit(phil.page, ['S1'], false)
  await expect(phil.page.getByText(/^Up next/).first()).toBeVisible()
  await shot(phil.page, `checkout-hints/phone-row-setup${suffix}.png`)
  await phil.ctx.close()
})
