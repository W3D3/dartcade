import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// What a board's bridge reports about itself and its Board Manager: the Boards page's Diagnostics
// card and the admin System page's Bridges card. The stack has no bridge, so the report is mocked
// (synthetic). docs/bridge-diagnostics/<scene>-<size>.png
const report = {
  bridge_version: '0.19.1',
  os: 'windows',
  arch: 'amd64',
  run_mode: 'service',
  container: false,
  uptime_s: 3 * 3600 + 12 * 60,
  bm_version: '2.2.0',
  bm_flavour: 'desktop',
  bm_flavour_from: 'process',
  cameras: { count: 3, width: 1280, height: 720, fps: 30 },
  paths: {
    ws: { frames: 1240, darts: 87, refused: 0, beds_upper: 0, beds_camel: 87, last_bed: 'singleInner' },
    poll: { frames: 5310, darts: 2, refused: 0, beds_upper: 0, beds_camel: 2, last_bed: 'triple' },
  },
}

async function online(page: Page, clockSkewS: number | null = null) {
  await page.route('**/api/boards', async route => {
    const res = await route.fetch()
    const body = (await res.json()) as { boards: Record<string, unknown>[] }
    body.boards = body.boards.map((b, i) =>
      i === 0 ? { ...b, online: true, bridgeVersion: '0.19.1', bmVersion: '2.2.0', bmReachable: true } : b,
    )
    await route.fulfill({ response: res, json: body })
  })
  await page.route(/\/api\/boards\/[^/]+\/status$/, route =>
    route.fulfill({ json: { status: 'Throw', running: true, event: 'Throw detected' } }),
  )
  await page.route(/\/api\/boards\/[^/]+\/motion$/, route =>
    route.fulfill({ json: { motion: { state: 'stable', since: new Date(Date.now() - 40_000).toISOString() } } }),
  )
  await page.route(/\/api\/boards\/[^/]+\/diagnostics$/, route =>
    route.fulfill({
      json: (() => {
        const receivedAt = new Date(Date.now() - 90_000)
        const sentAt = new Date(receivedAt.getTime() + (clockSkewS ?? 0) * 1000)
        return {
          online: true,
          receivedAt: receivedAt.toISOString(),
          clockSkewS,
          telemetry: true,
          diagnostics: { ...report, sent_at: sentAt.toISOString() },
        }
      })(),
    }),
  )
}

for (const [view, name] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`Boards page Diagnostics card with the bridge report, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await online(page)
    await page.goto('/#/settings/boards')
    const card = page.getByRole('region', { name: 'Diagnostics' })
    await card.scrollIntoViewIfNeeded()
    await card.getByRole('button', { name: 'Show' }).click()
    await expect(card.getByTestId('bridge-diagnostics')).toContainText('Autodarts Desktop app')
    await card.getByTestId('bridge-diagnostics').scrollIntoViewIfNeeded()
    await shot(page, `bridge-diagnostics/card-${name}.png`)
    await ctx.close()
  })
}

// A bridge whose computer's clock runs 15 minutes ahead: the card warns about it
for (const [view, name] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`Diagnostics card warning about the bridge clock, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await online(page, 900)
    await page.goto('/#/settings/boards')
    const card = page.getByRole('region', { name: 'Diagnostics' })
    await card.scrollIntoViewIfNeeded()
    await card.getByRole('button', { name: 'Show' }).click()
    const report = card.getByTestId('bridge-diagnostics')
    await expect(report).toContainText('15 min ahead of the server')
    await report.getByRole('status').scrollIntoViewIfNeeded()
    await shot(page, `bridge-diagnostics/clock-${name}.png`)
    await report.getByText('Send troubleshooting data').scrollIntoViewIfNeeded()
    await shot(page, `bridge-diagnostics/telemetry-switch-${name}.png`)
    await ctx.close()
  })
}

test('admin System page Bridges card, desktop', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  await page.route('**/api/admin/system', async route => {
    const res = await route.fetch()
    const body = (await res.json()) as Record<string, unknown>
    body.bridges = [
      { bridgeVersion: '0.19.1', bmVersion: '1.0.7', bmFlavour: 'headless', os: 'linux', boards: 14 },
      { bridgeVersion: '0.19.1', bmVersion: '2.2.0', bmFlavour: 'desktop', os: 'windows', boards: 3 },
      { bridgeVersion: '0.18.0', bmVersion: '2.1.1', bmFlavour: 'unknown', os: 'linux', boards: 1 },
    ]
    await route.fulfill({ response: res, json: body })
  })
  await page.goto('/#/admin/system')
  const card = page.getByRole('region', { name: 'Bridges' })
  await expect(card).toContainText('Desktop app')
  await card.scrollIntoViewIfNeeded()
  await shot(page, 'bridge-diagnostics/admin-system-desktop.png')
  await ctx.close()
})
