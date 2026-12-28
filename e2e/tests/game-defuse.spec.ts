import { test, expect } from '../fixtures/auth.js'
import { startGame } from '../fixtures/lobby.js'
import { E2E_ORIGIN } from '../fixtures/origin.js'

const headers = { Origin: E2E_ORIGIN }

// What a real user sees: the flag is turned on for this one account at #/admin/flags while the SPA is
// already open (no FLAGS_ON for everyone, no reload), then its tile is clicked. The first Bomb Defusal
// test below used to pass on a stack where the flag was on from the start, and missed a stale game list.
for (const [size, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const) {
  test(`bomb defusal: a flag turned on for one user after the page loaded, picked from its tile (${size})`, async ({ adminPage: page }) => {
    test.slow()
    await page.setViewportSize(viewport)
    const key = 'gamemode.defuse.enabled'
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
      await expect(page.getByRole('button', { name: /^Bomb Defusal(:|$)/ })).toHaveCount(0)

      expect((await set({ mode: 'users', userIds: [me.id] })).ok()).toBeTruthy()
      // A card, or on a phone with a game open its chip
      const tile = page
        .locator('main')
        .getByRole('button', { name: /^Bomb Defusal(:|$)/ })
        .filter({ visible: true })
        .first()
      await expect(tile).toBeVisible({ timeout: 40_000 })
      await tile.click()

      await expect(page.getByRole('heading', { name: 'Bomb Defusal' })).toBeVisible()
      for (const [group, choices] of [
        ['Difficulty', ['Easy', 'Normal', 'Hard', 'Custom']],
        ['Bust penalty', ['None', '10 s', '15 s', '30 s']],
      ] as const) {
        await expect(page.getByRole('group', { name: new RegExp(`^${group}`) })).toBeVisible({ timeout: 15_000 })
        for (const c of choices) {
          const radio = page.getByRole('radio', { name: c, exact: true })
          await expect(radio).toBeVisible()
          expect((await radio.boundingBox())?.height ?? 0).toBeGreaterThan(10)
        }
      }
      await page.getByRole('radio', { name: 'Hard', exact: true }).click()
      await page.getByRole('button', { name: /Choose players/ }).click()
      await page.waitForURL('**/#/lobby')
      // toContainText: the lobby's game line is hidden on a phone, whose card shows only part of it
      await expect(page.locator('body')).toContainText('Bomb Defusal')
      await expect(page.locator('body')).toContainText('Hard')
    } finally {
      await page.request.delete(`${E2E_ORIGIN}/api/admin/flags/${key}`, { headers })
    }
  })
}

// Every playable mode's tile opens its own setup card, never another mode's
test('play page: each mode tile opens its own setup card', async ({ adminPage: page }) => {
  test.slow()
  await page.goto('/#/play')
  const tiles = page.locator('main [data-game]:not([aria-disabled="true"])')
  await expect(tiles.first()).toBeVisible()
  const names = (await tiles.evaluateAll(els => els.map(e => (e.getAttribute('aria-label') ?? '').split(':')[0]))).filter(Boolean)
  expect(names).toContain('X01')
  for (const name of names) {
    await page.goto('/#/play')
    await page
      .locator('main')
      .getByRole('button', { name: `${name}:`, exact: false })
      .first()
      .click()
    await expect(page.getByRole('heading', { name, exact: true }), `the ${name} tile opened another game`).toBeVisible()
  }
})

test('bomb defusal: cut every grey wire in order and defuse the bomb', async ({ adminPage: page }) => {
  // Bomb Defusal is behind gamemode.defuse.enabled, which the e2e stack turns on (FLAGS_ON)
  await startGame(page, {
    mode: 'Bomb Defusal',
    setup: async p => {
      await p.getByRole('radio', { name: 'Easy' }).click()
    },
  })

  // Easy is five grey wires, each cut by singles: any dart that reaches 0 cuts one. Each wire's number is on its card
  for (let wire = 1; wire <= 5; wire++) {
    const card = page.getByRole('region', { name: new RegExp(`^Live wire ${wire} of 5: \\d+`) })
    const label = (await card.getAttribute('aria-label')) ?? ''
    const number = Number(/: (\d+),/.exec(label)?.[1])
    // Up to 60: up to three singles
    for (const n of [20, 20, 20].map((_, i) => Math.min(20, number - 20 * i)).filter(n => n > 0))
      await page.click(`button[aria-label="Single ${n}"]`)
    await page.getByRole('button', { name: /^(Next|Finish|See result)/ }).click()
  }

  // Its own result screen: every wire cut, the time left
  await expect(page.getByRole('heading', { name: 'Bomb defused' })).toBeVisible()
  await expect(page.getByText('5/5').first()).toBeVisible()
})
