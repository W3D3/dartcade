import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// Adding a board when you already have one (behind boards.vision.enabled): the Add a board chip leads to the
// Install the bridge page, and a Board Manager board whose bridge is too old to switch says how to get the
// Source card. The stack has no bridge, so the first board is answered as online. docs/vision-boards/<scene>-<size>.png
async function oldBridge(page: Page) {
  await page.route('**/api/boards', async route => {
    const res = await route.fetch()
    const body = (await res.json()) as { boards: Record<string, unknown>[] }
    body.boards = body.boards.map((b, i) =>
      i === 0
        ? {
            ...b,
            online: true,
            bridgeVersion: '0.20.0',
            bmVersion: '2.2.0',
            bmReachable: true,
            detectionSource: 'board-manager',
            canSwitchSource: false,
          }
        : b,
    )
    await route.fulfill({ response: res, json: body })
  })
  await page.route(/\/api\/boards\/[^/]+\/status$/, route =>
    route.fulfill({ json: { status: 'Throw', running: true, event: 'Throw detected' } }),
  )
  await page.route('**/api/bridge-install-tokens', route => route.fulfill({ json: { token: 'dct_install_7KQ4M2XD' } }))
}

for (const [view, name] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`Add a board and the Vision hint, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await oldBridge(page)
    await page.goto('/#/settings/boards')
    const add = page.getByRole('link', { name: 'Add a board' })
    await expect(add).toBeVisible()
    await expect(page.getByText('Its bridge is too old to switch')).toBeVisible()
    await shot(page, `vision-boards/add-board-${name}.png`)
    await add.click()
    await expect(page).toHaveURL(/install/)
    await shot(page, `vision-boards/add-board-install-${name}.png`)
    await ctx.close()
  })
}
