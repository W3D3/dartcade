// Resetting the board after a light effect, on the built-in profile: the seat colour resets the board 1.5 s after it
// settled (the default), a bust can't (darts are on the board), and the board's own switch sits by the lights switch.
// The lights API answers for real; only the devices and the bridge being online are mocked.
import { test, expect } from '@playwright/test'
import type { Page, Route } from '@playwright/test'
import { open, shot } from './helpers.js'

const device = (over: Record<string, unknown>) => ({
  mac: 'a8032a7f3a2c',
  version: '0.15.0',
  segments: 1,
  segmentMode: 'whole',
  maxBri: 178,
  reachable: true,
  since: new Date().toISOString(),
  ...over,
})

async function withDevices(page: Page, boardId: string) {
  await page.route(`**/api/boards/${boardId}/lights`, async (route: Route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const body = (await (await route.fetch()).json()) as Record<string, unknown>
    await route.fulfill({
      json: {
        ...body,
        bridgeOnline: true,
        bridgeOutdated: false,
        devices: [device({ id: 'd1', name: 'Dartboard ring', host: '192.168.1.48', leds: 120 })],
      },
    })
  })
  await page.route('**/api/boards', async route => {
    const body = (await (await route.fetch()).json()) as { boards: Record<string, unknown>[] }
    await route.fulfill({ json: { ...body, boards: body.boards.map(b => ({ ...b, online: true })) } })
  })
}

for (const [view, name] of [
  [{ width: 1440, height: 1400, scale: 2 }, 'desktop'],
  [{ width: 390, height: 1800, scale: 2 }, 'phone'],
] as const) {
  test(`lights: the board resets after the seat colour, a bust can't reset it (${name})`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    const { boards } = (await (await page.request.get('/api/boards')).json()) as { boards: { id: string }[] }
    await withDevices(page, boards[0].id)
    await page.goto(`/#/settings/lights?board=${boards[0].id}`)
    const seat = page.getByRole('button', { name: 'Reset the board after Turn changes: on, 1.5 s' })
    await expect(seat).toBeVisible()
    await expect(page.getByRole('switch', { name: /Reset the board after lights/ })).toBeChecked()
    await shot(page, `lights-reset/effects-${name}.png`)

    await seat.click()
    const panel = page.getByRole('dialog', { name: 'Reset the board after Turn changes' })
    await expect(panel.getByRole('radio', { name: '1.5 s' })).toBeChecked()
    await shot(page, `lights-reset/seat-colour-${name}.png`)
    await page.keyboard.press('Escape')

    const bust = page.getByRole('button', { name: /^Reset the board after Bust: off/ })
    await bust.scrollIntoViewIfNeeded()
    await bust.click()
    await expect(page.getByText('It plays while darts are on the board, and a reset would wipe them.')).toBeVisible()
    await shot(page, `lights-reset/bust-greyed-${name}.png`)
    await ctx.close()
  })
}
