import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The board's Dart source card (#846): Board Manager or the bridge's cameras. The stack has no
// bridge, so the board's connection and its cameras are mocked. docs/board-source/<scene>-<size>.png
async function online(page: Page, board: { detectionSource: 'board-manager' | 'cameras'; canSwitchSource: boolean }) {
  await page.route('**/api/boards', async route => {
    const res = await route.fetch()
    const body = (await res.json()) as { boards: Record<string, unknown>[] }
    body.boards = body.boards.map((b, i) =>
      i === 0 ? { ...b, online: true, bridgeVersion: '0.21.0', bmVersion: '2.2.0', bmReachable: true, ...board } : b,
    )
    await route.fulfill({ response: res, json: body })
  })
  await page.route(/\/api\/boards\/[^/]+\/status$/, route =>
    route.fulfill({ json: { status: 'Throw', running: true, event: 'Throw detected' } }),
  )
  await page.route(/\/api\/boards\/[^/]+\/vision$/, route =>
    route.fulfill({
      json: {
        calibrating: false,
        rings: null,
        cameras: [0, 1, 2].map(i => ({
          input: `/dev/v4l/by-path/platform-usb-0:${i + 1}:1.0-video-index0`,
          width: 1280,
          height: 720,
          calibrated: false,
          errorPx: null,
          errorMm: null,
          edges: null,
          wires: [],
        })),
      },
    }),
  )
}

for (const [view, name] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`Dart source card on a Board Manager board, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await online(page, { detectionSource: 'board-manager', canSwitchSource: false })
    await page.goto('/#/settings/boards')
    const game = page.getByRole('region', { name: 'Game' })
    await game.scrollIntoViewIfNeeded()
    await shot(page, `board-source/before-${name}.png`)

    await online(page, { detectionSource: 'board-manager', canSwitchSource: true })
    await page.reload()
    const card = page.getByRole('region', { name: 'Dart source' })
    await expect(card.getByRole('radio', { name: /Board Manager/ })).toHaveAttribute('aria-checked', 'true')
    await card.scrollIntoViewIfNeeded()
    await shot(page, `board-source/board-manager-${name}.png`)
    await ctx.close()
  })

  test(`Dart source card on a camera board that isn't calibrated, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await online(page, { detectionSource: 'cameras', canSwitchSource: true })
    await page.goto('/#/settings/boards')
    const card = page.getByRole('region', { name: 'Dart source' })
    await expect(card).toContainText("The cameras aren't calibrated yet")
    await card.scrollIntoViewIfNeeded()
    await shot(page, `board-source/uncalibrated-${name}.png`)
    await ctx.close()
  })
}
