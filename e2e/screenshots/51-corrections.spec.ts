import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { open, shot, hostLobby, addGuest, X01, startLobbyGame, boardDart, BASE } from './helpers.js'

// Correcting a dart on the match screen: docs/corrections/<layout>-<size>-<state>.jpg.
// CORR_SHOTS=before takes the same scenes on the old code (prefix `before-`).

const before = process.env.CORR_SHOTS === 'before'
const SIZES = {
  '1920x1080': { width: 1920, height: 1080, scale: 1 },
  '1440x900': { width: 1440, height: 900, scale: 1 },
  '1180x820': { width: 1180, height: 820, scale: 1 },
  '820x1180': { width: 820, height: 1180, scale: 1 },
  '844x390': { width: 844, height: 390, scale: 1 },
  '390x844': { width: 390, height: 844, scale: 1 },
}
const LAYOUTS = {
  'x01-duel': { game: X01(), guests: ['Anna'], sizes: Object.keys(SIZES) },
  'x01-solo': { game: X01(), guests: [], sizes: ['1440x900', '390x844'] },
  'x01-party': { game: X01(), guests: ['Anna', 'Ben'], sizes: ['1440x900', '390x844'] },
  'cricket-duel': { game: { gameId: 'cricket', config: {} }, guests: ['Anna'], sizes: ['1440x900', '390x844'] },
}
const file = (layout: string, size: string, state: string) => `corrections/${before ? 'before-' : ''}${layout}-${size}-${state}.jpg`
const thrown = (page: Page) => page.getByRole('button', { name: /Correct this dart/ })

/** The board in place of the keypad: the header's Board toggle, or the phone's single button. */
async function showBoard(page: Page) {
  const phone = page.getByRole('button', { name: 'Enter darts on the board' })
  const toggle = page.getByRole('banner').getByRole('button', { name: 'Board', exact: true })
  await expect(phone.or(toggle)).toBeVisible()
  if (await phone.isVisible()) await phone.click()
  else if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click()
  await expect(page.getByRole('application', { name: 'Dartboard' })).toBeVisible()
}

for (const [layout, { game, guests, sizes }] of Object.entries(LAYOUTS)) {
  for (const size of sizes) {
    test(`${layout} ${size}: a visit, then its first dart picked for correction`, async ({ browser }) => {
      const { ctx, page } = await open(browser, 'luke', SIZES[size as keyof typeof SIZES])
      const lobby = await hostLobby(page, "Luke's lobby", game)
      for (const name of guests) await addGuest(page, lobby, name)
      const sessionId = await startLobbyGame(page, lobby)
      await showBoard(page)
      for (const d of ['T20', 'S1', 'S5']) await boardDart(page, d)
      await expect(thrown(page)).toHaveCount(3)

      await thrown(page).first().click()
      await expect(page.locator('[data-dart-selected]')).toHaveCount(1)
      await shot(page, file(layout, size, 'selected'))
      await page.request.delete(`/api/sessions/${sessionId}`, { headers: { Origin: BASE } })
      await ctx.close()
    })
  }
}
