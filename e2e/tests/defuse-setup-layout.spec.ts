import { test, expect } from '../fixtures/auth.js'

// Bomb Defusal's setup card with Custom picked: the difficulty control spans the card's row with buttons at
// least 44 px tall, and nothing (wire rows, gauge, Hours/Minutes/Seconds) reaches past the card's right edge.

test.setTimeout(90_000)

for (const [width, height] of [
  [1440, 900],
  [1280, 720],
  [1024, 768],
  [768, 1024],
  [390, 844],
  [320, 640],
]) {
  test(`Defusal Custom setup fits the card at ${width}px`, async ({ adminPage: page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/#/play', { waitUntil: 'commit' })
    await page
      .locator('main')
      .getByRole('button', { name: /^Bomb Defusal(:|$)/ })
      .filter({ visible: true })
      .first()
      .click({ timeout: 60_000 })
    await page.getByRole('radio', { name: 'Custom' }).click()
    await expect(page.getByText('Wire 6').first()).toBeVisible()

    const card = page.getByRole('radio', { name: 'Custom' }).locator('xpath=ancestor::*[@aria-label="Game settings"][1]')
    const cardBox = (await card.boundingBox())!
    const difficulty = page
      .getByRole('radiogroup')
      .filter({ has: page.getByRole('radio', { name: 'Extreme' }) })
      .first()
    const dBox = (await difficulty.boundingBox())!
    expect(dBox.width, 'difficulty spans the card').toBeGreaterThan(cardBox.width * 0.8)
    for (const b of await difficulty.getByRole('radio').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)

    const rightEdge = cardBox.x + cardBox.width
    const overflowing = await card.evaluate((el, edge) => {
      const out: string[] = []
      for (const e of el.querySelectorAll('*')) {
        const r = e.getBoundingClientRect()
        if (r.width > 0 && r.height > 0 && r.right > edge + 0.5 && getComputedStyle(e).position !== 'fixed')
          out.push(`${e.tagName} ${(e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 20)} ${Math.round(r.right - edge)}`)
      }
      return out
    }, rightEdge)
    expect(overflowing, 'elements past the card edge').toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'page scrolls sideways').toBe(true)
    for (const name of ['Hours', 'Minutes', 'Seconds']) {
      const box = (await page.getByRole('textbox', { name }).boundingBox())!
      expect(box.x + box.width, `${name} visible`).toBeLessThanOrEqual(rightEdge + 0.5)
    }
  })
}
