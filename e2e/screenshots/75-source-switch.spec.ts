import { test, expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The Dart source card's one-click switch between Board Manager and Dartcade Vision (spec
// 2026-12-30-bm-vision-switch-design.md): confirm, switching, refused with Retry, and the notes for
// a bridge that leaves Autodarts to the owner. The stack has no bridge, so the board's connection
// and the bridge's answer are mocked. docs/source-switch/<scene>-<size>.png
type Control = 'managed' | 'manual' | null

async function online(page: Page, boardManagerControl: Control) {
  await page.route('**/api/boards', async route => {
    const res = await route.fetch()
    const body = (await res.json()) as { boards: Record<string, unknown>[] }
    body.boards = body.boards.map((b, i) =>
      i === 0
        ? {
            ...b,
            online: true,
            bridgeVersion: '0.22.0',
            bmVersion: '2.2.0',
            bmReachable: true,
            detectionSource: 'board-manager',
            canSwitchSource: true,
            boardManagerControl,
          }
        : b,
    )
    await route.fulfill({ response: res, json: body })
  })
  await page.route(/\/api\/boards\/[^/]+\/status$/, route => route.fulfill({ json: { status: 'Throw', running: true, event: null } }))
}

// Clear of the phone's tab bar, which covers the bottom of the page
const centre = (line: Locator) => line.evaluate(el => el.scrollIntoView({ block: 'center' }))

async function card(page: Page) {
  await page.goto('/#/settings/boards')
  const card = page.getByRole('region', { name: 'Dart source' })
  await expect(card.getByRole('radio', { name: /Board Manager/ })).toHaveAttribute('aria-checked', 'true')
  await card.scrollIntoViewIfNeeded()
  return card
}

for (const [view, name] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`source switch on a managed Linux bridge, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await online(page, 'managed')
    const source = await card(page)
    await shot(page, `source-switch/idle-${name}.png`)

    await source.getByRole('radio', { name: /Dartcade Vision/ }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Stops Autodarts on this machine and starts Dartcade Vision.')
    await shot(page, `source-switch/confirm-${name}.png`)

    // The bridge is still stopping Autodarts: its answer never comes
    await page.route(/\/api\/boards\/[^/]+\/source$/, () => {})
    await dialog.getByRole('button', { name: 'Switch to Dartcade Vision' }).click()
    await expect(source.getByRole('status')).toContainText('Stopping Autodarts and starting Dartcade Vision')
    await centre(source.getByRole('status'))
    await shot(page, `source-switch/switching-${name}.png`)
    await ctx.close()
  })

  test(`source switch refused, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await online(page, 'managed')
    await page.route(/\/api\/boards\/[^/]+\/source$/, route =>
      route.fulfill({
        status: 409,
        json: { error: "camera /dev/video0 doesn't open: device busy" },
      }),
    )
    const source = await card(page)
    await source.getByRole('radio', { name: /Dartcade Vision/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Switch to Dartcade Vision' }).click()
    await expect(source.getByRole('alert')).toContainText("doesn't open")
    await expect(source.getByRole('button', { name: 'Retry' })).toBeVisible()
    await expect(source.getByRole('radio', { name: /Board Manager/ })).toHaveAttribute('aria-checked', 'true')
    await centre(source.getByRole('alert'))
    await shot(page, `source-switch/failed-${name}.png`)
    await ctx.close()
  })
}

for (const [control, scene] of [
  ['manual', 'manual'],
  [null, 'older-bridge'],
] as const) {
  test(`source switch, ${scene}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', VIEW.wide)
    await online(page, control)
    const source = await card(page)
    await source.getByRole('radio', { name: /Dartcade Vision/ }).click()
    await expect(page.getByRole('dialog')).toContainText('Stop it first')
    await shot(page, `source-switch/${scene}-desktop.png`)
    await ctx.close()
  })
}
