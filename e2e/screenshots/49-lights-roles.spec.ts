// Board lights and ambient lights, against a mocked lights API: the ring around the board is a board
// light (steady while darts are thrown, the cameras read the board under it), the shelf strip is
// ambient. The scene shows the device list, the note over the effects and the edit dialog's choice.
import { test, expect } from '@playwright/test'
import type { Page, Route } from '@playwright/test'
import { open, shot } from './helpers.js'

const device = (over: Record<string, unknown>) => ({
  mac: 'a8032a7f3a2c',
  version: '0.15.0',
  segments: 1,
  segmentMode: 'whole',
  maxBri: 178,
  role: 'board',
  reachable: true,
  since: new Date().toISOString(),
  ...over,
})

async function mockLights(page: Page, boardId: string) {
  const devices = [
    device({ id: 'd1', name: 'Dartboard ring', host: '192.168.1.48', leds: 120 }),
    device({ id: 'd2', mac: 'a8032a7f3a99', name: 'Shelf strip', host: '192.168.1.61', leds: 60, role: 'ambient' }),
  ]
  const profile = await (await page.request.get(`/api/boards/${boardId}/lights`)).json()
  await page.route(`**/api/boards/${boardId}/lights**`, async (route: Route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    if (req.method() === 'GET' && path.endsWith('/lights'))
      return route.fulfill({
        json: { ...profile, enabled: true, bridgeOnline: true, bridgeOutdated: false, devices, found: [], probe: null, scanError: null },
      })
    return route.fulfill({ status: 404, json: { error: 'not mocked' } })
  })
}

for (const [view, name] of [
  [{ width: 1440, height: 1100, scale: 2 }, 'desktop'],
  [{ width: 390, height: 1600, scale: 2 }, 'phone'],
] as const) {
  test(`lights: a board light stays steady, an ambient light plays every effect (${name})`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    const { boards } = (await (await page.request.get('/api/boards')).json()) as { boards: { id: string }[] }
    await mockLights(page, boards[0].id)
    await page.route('**/api/boards', async route => {
      const res = await route.fetch()
      const body = (await res.json()) as { boards: Record<string, unknown>[] }
      await route.fulfill({ json: { ...body, boards: body.boards.map(b => ({ ...b, online: true })) } })
    })
    await page.goto(`/#/settings/lights?board=${boards[0].id}`)
    await expect(page.getByText('Board light · Whole strip')).toBeVisible()
    await expect(page.getByText('Ambient · Whole strip')).toBeVisible()
    await expect(page.getByRole('note')).toContainText('These effects play on your ambient lights')
    await shot(page, `lights-roles/devices-${name}.png`)

    await page.getByRole('button', { name: 'More for Dartboard ring: segments, rename, remove' }).click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('radio', { name: 'Board light' })).toBeChecked()
    await expect(dialog.getByText('Cameras need steady light')).toBeVisible()
    await shot(page, `lights-roles/edit-board-light-${name}.png`)
    await ctx.close()
  })
}
