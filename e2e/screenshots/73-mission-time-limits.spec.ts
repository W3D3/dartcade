import { test, expect, type Page } from '@playwright/test'
import { VIEW, docPath, open } from './helpers.js'

// The mission builder's time limit: the 10m, 15m, 30m, 1h chips and the Custom duration input with
// hours; docs/mission-time-limits/*.png.

const SIZES = [
  ['desktop', VIEW.wide],
  ['phone', VIEW.phone],
] as const

async function newBuilder(page: Page): Promise<void> {
  await page.goto('/#/play/missions')
  await page.evaluate(() => localStorage.removeItem('mission-draft:new'))
  await page.goto('/#/play/missions/new')
  await expect(page.getByRole('main').getByRole('heading', { name: 'New mission' })).toBeVisible()
}

/** The time limit control and what is under it, with room around it. */
async function shot(page: Page, file: string): Promise<void> {
  const group = page.getByRole('radiogroup', { name: 'Time limit' })
  await group.evaluate(e => e.scrollIntoView({ block: 'start' }))
  const a = (await group.boundingBox())!
  const help = page.getByText(/The clock starts when you press Start/)
  const b = (await help.boundingBox())!
  const vp = page.viewportSize()!
  const x = vp.width < 500 ? 0 : Math.max(0, a.x - 420)
  const y = Math.max(0, a.y - 40)
  const bottom = Math.min(b.y + b.height + 16, vp.height - (vp.width < 500 ? 100 : 0))
  await page.screenshot({
    path: docPath(`mission-time-limits/${file}`),
    clip: { x, y, width: Math.min(vp.width - x, 900), height: bottom - y },
    animations: 'disabled',
    caret: 'hide',
  })
}

for (const [size, view] of SIZES) {
  test(`the presets and the custom duration, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await newBuilder(page)
    const limit = page.getByRole('radiogroup', { name: 'Time limit' })
    await expect(limit.getByRole('radio')).toHaveText(['None', '10m', '15m', '30m', '1h', 'Custom'])
    await limit.getByRole('radio', { name: '30m', exact: true }).click()
    await shot(page, `presets-${size}.png`)

    await limit.getByRole('radio', { name: 'Custom', exact: true }).click()
    const hours = page.getByRole('textbox', { name: 'Hours' })
    await hours.fill('1')
    await page.getByRole('textbox', { name: 'Minutes' }).fill('15')
    await page.getByRole('textbox', { name: 'Seconds' }).fill('0')
    await hours.focus()
    await expect(page.getByText('Total: 1 h 15 min')).toBeVisible()
    await shot(page, `custom-${size}.png`)

    await hours.press('ArrowUp')
    await expect(page.getByText('Total: 2 h 15 min')).toBeVisible()

    await hours.fill('0')
    await page.getByRole('textbox', { name: 'Minutes' }).fill('0')
    await page.getByRole('textbox', { name: 'Seconds' }).fill('10')
    await expect(page.getByRole('alert').filter({ hasText: 'between 30 seconds and 24 hours' })).toBeVisible()
    await shot(page, `error-${size}.png`)
    await ctx.close()
  })
}
