import { test, expect } from '../fixtures/auth.js'
import { startGame } from '../fixtures/lobby.js'
import { E2E_ORIGIN } from '../fixtures/origin.js'

const headers = { Origin: E2E_ORIGIN }

// The flag tests below write one global override of gamemode.soccer.enabled, and the first test needs its default
// (admins): under fullyParallel they'd race, so this file runs its tests one after another in one worker
test.describe.configure({ mode: 'default' })

test('dart soccer: a bull wins the ball, doubles with it are goals, the first to the target wins', async ({ adminPage: page }) => {
  // Dart Soccer is behind gamemode.soccer.enabled, admins only: adminPage (made an admin by the auth fixture)
  await startGame(page, {
    mode: 'Dart Soccer',
    guests: ['Guest One'],
    setup: async p => {
      await p.getByRole('radio', { name: '3', exact: true }).click()
      await p.locator('fieldset', { hasText: 'Bull off' }).getByRole('radio', { name: 'Off', exact: true }).click()
    },
  })
  await expect(page.locator('button[aria-label="Single 1"]')).toBeVisible()

  // Nobody has the ball: the host's double is wasted, then the outer bull wins it and D20 scores
  await page.getByRole('button', { name: 'Double', exact: true }).click()
  await page.click('button[aria-label="Double 16"]')
  await page.click('button[aria-label="Outer bull, 25"]')
  await page.getByRole('button', { name: 'Double', exact: true }).click()
  await page.click('button[aria-label="Double 20"]')
  await expect(page.getByText('Ball + goal').first()).toBeVisible()
  await page.getByRole('button', { name: 'Next player' }).click()
  // Unique doubles (on by default): D20 again is no goal

  // The guest throws wide; the host keeps the ball and scores twice more to win 3-0
  await page.getByRole('button', { name: 'Next player' }).click()
  await page.getByRole('button', { name: 'Double', exact: true }).click()
  await page.click('button[aria-label="Double 20"]')
  await expect(page.getByText('Already scored').first()).toBeVisible()
  await page.getByRole('button', { name: 'Double', exact: true }).click()
  await page.click('button[aria-label="Double 5"]')
  await page.getByRole('button', { name: 'Double', exact: true }).click()
  await page.click('button[aria-label="Double 8"]')
  await page.getByRole('button', { name: 'Finish game' }).click()
  await expect(page.getByText('Full time').first()).toBeVisible()
  await expect(page.getByText('Goals · first to 3')).toBeVisible()
})

// What a real user sees: the flag is turned on for this one account at #/admin/flags while the SPA is
// already open (no FLAGS_ON for everyone, no reload), then its tile is clicked, as Bomb Defusal's test does
for (const [size, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const) {
  test(`dart soccer: a flag turned on for one user after the page loaded, picked from its tile (${size})`, async ({ adminPage: page }) => {
    test.slow()
    await page.setViewportSize(viewport)
    const key = 'gamemode.soccer.enabled'
    const me = (await (await page.request.get(`${E2E_ORIGIN}/api/me`)).json()) as { id: string }
    const set = (body: object) => page.request.put(`${E2E_ORIGIN}/api/admin/flags/${key}`, { data: body, headers })
    try {
      await set({ mode: 'off' })
      await page.goto('/#/play')
      await expect(
        page
          .getByRole('button', { name: /^X01(:|$)/ })
          .filter({ visible: true })
          .first(),
      ).toBeVisible()
      await expect(page.getByRole('button', { name: /^Dart Soccer(:|$)/ })).toHaveCount(0)

      expect((await set({ mode: 'users', userIds: [me.id] })).ok()).toBeTruthy()
      // A card, or on a phone with a game open its chip
      const tile = page
        .locator('main')
        .getByRole('button', { name: /^Dart Soccer(:|$)/ })
        .filter({ visible: true })
        .first()
      await expect(tile).toBeVisible({ timeout: 40_000 })
      await tile.click()

      await expect(page.getByRole('heading', { name: 'Dart Soccer' })).toBeVisible()
      const group = (name: string) => page.getByRole('group', { name: new RegExp(`^${name}`) })
      for (const [name, choices] of [
        ['First to', ['3', '5', '10', '20']],
        ['Require unique doubles', ['On', 'Off']],
        ['Format', ['Singles', 'Teams']],
        ['Bull off', ['Off', 'WDC', 'PDC']],
      ] as const) {
        await expect(group(name)).toBeVisible({ timeout: 15_000 })
        for (const c of choices) {
          const radio = group(name).getByRole('radio', { name: c, exact: true })
          await expect(radio).toBeVisible()
          expect((await radio.boundingBox())?.height ?? 0).toBeGreaterThan(10)
        }
      }
      await group('First to').getByRole('radio', { name: '5', exact: true }).click()
      await group('Require unique doubles').getByRole('radio', { name: 'Off', exact: true }).click()
      await page.getByRole('button', { name: /Choose players/ }).click()
      await page.waitForURL('**/#/lobby')
      // toContainText: the lobby's game line is hidden on a phone, whose card shows only part of it
      await expect(page.locator('body')).toContainText('Dart Soccer')
      await expect(page.locator('body')).toContainText('First to 5')
      await expect(page.locator('body')).not.toContainText('unique doubles')
    } finally {
      await page.request.delete(`${E2E_ORIGIN}/api/admin/flags/${key}`, { headers })
    }
  })
}
