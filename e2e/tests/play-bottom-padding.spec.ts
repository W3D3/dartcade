import { test, expect } from '../fixtures/auth.js'

// The Play page's game list used to end flush against the bottom of the scroll container.

test.setTimeout(90_000)

for (const [width, height] of [
  [1440, 900],
  [390, 844],
]) {
  test(`the last game tile keeps room under it at ${width}x${height}`, async ({ authedPage: page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/#/play', { waitUntil: 'commit' })
    const tiles = page.locator('section[aria-label="Games"] button:visible')
    await expect(tiles.first()).toBeVisible({ timeout: 60_000 })
    const main = page.locator('main:has(section[aria-label="Games"])')
    await main.evaluate(el => (el.scrollTop = el.scrollHeight))
    const tile = (await tiles.last().boundingBox())!
    const box = (await main.boundingBox())!
    expect(box.y + box.height - (tile.y + tile.height)).toBeGreaterThanOrEqual(16)
  })
}
