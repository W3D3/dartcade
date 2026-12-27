import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// Settings, regrouped: docs/settings-regroup/<scene>-<size>.png. Caller & sounds in one section,
// Game preferences as General plus one group per mode.
const SIZES = [
  ['desktop', VIEW.wide],
  ['phone', { ...VIEW.phone, height: 1400 }],
] as const

for (const [size, view] of SIZES) {
  test(`caller & sounds and game preferences, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'phil', view)
    await page.goto('/#/settings/caller')
    await expect(page.getByRole('heading', { name: 'Sound effects' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Caller voices' })).toBeVisible()
    await shot(page, `settings-regroup/caller-and-sounds-${size}.png`)

    await page.goto('/#/settings/sounds')
    await expect(page).toHaveURL(/#\/settings\/caller$/)

    await page.goto('/#/settings/game')
    await expect(page.getByRole('heading', { name: 'General', exact: true })).toBeVisible()
    await expect(page.getByText('Coach me as')).toHaveCount(0)
    await shot(page, `settings-regroup/general-${size}.png`)

    await page.goto('/#/settings/game/x01')
    await expect(page.getByRole('heading', { name: 'X01', exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'X01', exact: true })).toHaveAttribute('aria-current', 'true')
    await shot(page, `settings-regroup/x01-${size}.png`)
    await ctx.close()
  })
}
