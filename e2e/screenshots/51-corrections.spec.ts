import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { open, shot, hostLobby, addGuest, X01, startLobbyGame, boardDart, BASE } from './helpers.js'

// Correcting a dart on the match screen: docs/corrections/<layout>-<size>-<state>.jpg.
// CORR_SHOTS=before takes the same scenes on the old code (prefix `before-`, no lens).
// The lens: a held finger on tablets and phones (it floats above the finger), the mouse on desktops (over the pointer).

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
/** Lens shots: the spot (board units, y up) and the sizes they're taken at. */
const SPOTS = {
  t20: { at: { x: 0.02, y: 0.6 }, sizes: Object.keys(SIZES) },
  'near-miss': { at: { x: 0.05, y: 1.025 }, sizes: ['1440x900', '820x1180', '390x844'] },
  edge: { at: { x: 0.975, y: 0.04 }, sizes: ['1440x900', '820x1180', '844x390', '390x844'] },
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

/** Holds a finger (CDP touch, so the page sees a touch pointer) or rests the mouse on a board spot; returns the release. */
async function pointAt(page: Page, at: { x: number; y: number }, touch: boolean): Promise<() => Promise<void>> {
  const box = (await page.getByRole('application', { name: 'Dartboard' }).boundingBox())!
  const unit = box.width / 2.3
  const x = box.x + box.width / 2 + at.x * unit
  const y = box.y + box.height / 2 - at.y * unit
  if (!touch) {
    await page.mouse.move(x - 20, y + 20)
    await page.mouse.move(x, y, { steps: 4 })
    await expect(page.locator('[data-board-lens]')).toBeVisible()
    return async () => page.mouse.move(1, 1)
  }
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await expect(page.locator('[data-board-lens]')).toBeVisible()
  return async () => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
    await expect(page.locator('[data-board-lens]')).toHaveCount(0)
  }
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
      if (layout === 'x01-duel' && !before) await shot(page, file(layout, size, 'visit'))

      await thrown(page).first().click()
      await expect(page.locator('[data-dart-selected]')).toHaveCount(1)
      await shot(page, file(layout, size, 'selected'))
      for (const [spot, { at, sizes: spotSizes }] of Object.entries(SPOTS)) {
        if (before || (layout === 'x01-duel' ? !spotSizes.includes(size) : spot !== 't20')) continue
        const release = await pointAt(page, at, SIZES[size as keyof typeof SIZES].width <= 1180)
        await shot(page, file(layout, size, `lens-${spot}`), { keepPointer: true })
        await release()
      }
      await page.request.delete(`/api/sessions/${sessionId}`, { headers: { Origin: BASE } })
      await ctx.close()
    })
  }
}

// Settings → Game preferences: the Corrections card with its live lens, and a phone with the lens set beside the finger, large
for (const size of ['1440x900', '390x844'] as const) {
  test(`the Corrections card ${size}`, async ({ browser }) => {
    test.skip(before, 'new with the lens')
    const { ctx, page } = await open(browser, 'luke', SIZES[size])
    await page.goto('/#/settings/game')
    const card = page.getByRole('region', { name: 'Corrections' })
    await card.scrollIntoViewIfNeeded()
    await expect(card.locator('[data-board-lens]')).toBeVisible()
    await card.getByRole('radio', { name: '4×' }).click()
    await expect(card.getByRole('button', { name: 'Reset to defaults' })).toBeEnabled()
    await shot(page, `corrections/settings-${size}.jpg`)
    await card.getByRole('button', { name: 'Reset to defaults' }).click()
    await ctx.close()
  })
}

test('x01-duel 390x844: the lens beside the finger, large', async ({ browser }) => {
  test.skip(before, 'new with the lens')
  const { ctx, page } = await open(browser, 'luke', SIZES['390x844'])
  await page.addInitScript(() => localStorage.setItem('dartcade_lens', JSON.stringify({ touch: 'side', size: 'large' })))
  const lobby = await hostLobby(page, "Luke's lobby", X01())
  await addGuest(page, lobby, 'Anna')
  const sessionId = await startLobbyGame(page, lobby)
  await showBoard(page)
  for (const d of ['T20', 'S1', 'S5']) await boardDart(page, d)
  await thrown(page).first().click()
  const release = await pointAt(page, SPOTS.t20.at, true)
  await shot(page, file('x01-duel', '390x844', 'lens-side-large'), { keepPointer: true })
  await release()
  await page.request.delete(`/api/sessions/${sessionId}`, { headers: { Origin: BASE } })
  await ctx.close()
})

// A held finger with no dart selected (placing a new one): a thin crosshair marks the spot
test('x01-duel 390x844: the lens placing a new dart', async ({ browser }) => {
  test.skip(before, 'new with the lens')
  const { ctx, page } = await open(browser, 'luke', SIZES['390x844'])
  const lobby = await hostLobby(page, "Luke's lobby", X01())
  await addGuest(page, lobby, 'Anna')
  const sessionId = await startLobbyGame(page, lobby)
  await showBoard(page)
  await boardDart(page, 'T20')
  const release = await pointAt(page, { x: 0.32, y: 0.52 }, true)
  await expect(page.locator('[data-lens-crosshair]')).toBeVisible()
  await shot(page, file('x01-duel', '390x844', 'lens-new-dart'), { keepPointer: true })
  await release()
  await page.request.delete(`/api/sessions/${sessionId}`, { headers: { Origin: BASE } })
  await ctx.close()
})
