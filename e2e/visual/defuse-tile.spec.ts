// Bomb Defusal's tile on the Play page is a full card like the other Arcade modes, not a strip row.
// DEFUSE_SHOTS=<dir> also saves an image of the page.
import { test, expect } from '@playwright/test'
import { E2E_ORIGIN } from '../fixtures/origin.js'

const ACCOUNT = { email: 'visual@test.local', password: 'VisualPass1!' }
const HEADERS = { Origin: E2E_ORIGIN }
const SIZES = { d1440: { width: 1440, height: 900 }, p390: { width: 390, height: 844 } } as const

for (const size of ['d1440', 'p390'] as const) {
  test(`defuse tile on the Play page is a full card like minigolf's__${size}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: SIZES[size], reducedMotion: 'reduce' })
    const page = await ctx.newPage()
    expect((await page.request.post('/api/auth/sign-in/email', { data: ACCOUNT, headers: HEADERS })).ok()).toBeTruthy()
    await page.goto('/#/play')
    const defuse = page.locator('[data-game="defuse"]')
    await defuse.waitFor()
    if (process.env.DEFUSE_SHOTS) await page.screenshot({ path: `${process.env.DEFUSE_SHOTS}/play-${size}.png` })
    await expect(defuse, 'not a strip row').not.toHaveClass(/mini/)
    const [d, m] = await Promise.all([defuse.boundingBox(), page.locator('[data-game="minigolf"]').boundingBox()])
    expect(d!.height, 'as tall as the minigolf card').toBeGreaterThanOrEqual(m!.height - 1)
    expect(d!.width, 'as wide as the minigolf card').toBeGreaterThanOrEqual(m!.width - 1)
    await ctx.close()
  })
}
