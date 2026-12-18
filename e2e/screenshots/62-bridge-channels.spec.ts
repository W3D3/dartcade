import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The Boards page's Bridge updates card (bridge.channels.enabled): the release channel dropdown, and the
// Bridge cell of a board on an early access build. The stack has no bridge and no releases to offer, so
// the board list is mocked. docs/bridge-channels/<scene>-<size>.png
async function board(page: Page, channel: 'stable' | 'early') {
  const early = channel === 'early'
  await page.route('**/api/boards', async route => {
    const res = await route.fetch()
    const body = (await res.json()) as { boards: Record<string, unknown>[] }
    body.boards = body.boards.map((b, i) =>
      i === 0
        ? {
            ...b,
            online: true,
            bridgeVersion: early ? 'v0.22.0' : 'v0.21.0',
            bmVersion: '0.27.3',
            bridgeUpdate: { available: early ? 'v0.22.1' : null, updatable: true, channel },
            bridgeChannel: channel,
          }
        : b,
    )
    await route.fulfill({ response: res, json: body })
  })
}

for (const [view, name] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  for (const channel of ['stable', 'early'] as const) {
    test(`Bridge updates card, ${channel}, ${name}`, async ({ browser }) => {
      const { ctx, page } = await open(browser, 'admin', view)
      await board(page, channel)
      await page.goto('/#/settings/boards')
      const card = page.getByRole('region', { name: 'Bridge updates' })
      await expect(card.getByRole('combobox', { name: 'Release channel' })).toContainText(channel === 'early' ? 'Early access' : 'Stable')
      await card.scrollIntoViewIfNeeded()
      await shot(page, `bridge-channels/card-${channel}-${name}.png`)
      await ctx.close()
    })
  }

  test(`Bridge updates dropdown open, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await board(page, 'stable')
    await page.goto('/#/settings/boards')
    const card = page.getByRole('region', { name: 'Bridge updates' })
    await card.scrollIntoViewIfNeeded()
    await card.getByRole('combobox', { name: 'Release channel' }).click()
    await expect(page.getByRole('option', { name: 'Early access' })).toBeVisible()
    await shot(page, `bridge-channels/dropdown-${name}.png`)
    await ctx.close()
  })
}

test('An early access build with a newer one on offer, desktop', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  await board(page, 'early')
  await page.goto('/#/settings/boards')
  await expect(page.getByText('v0.22.0 early access · connected')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Update bridge' })).toBeVisible()
  await shot(page, 'bridge-channels/early-build-desktop.png')
  await ctx.close()
})
