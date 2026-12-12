import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The cameras' health under the Boards page's camera tiles, for a bridge scoring from its own
// cameras. The stack has no bridge, so the report is mocked. docs/camera-health/<scene>-<size>.png
const camera = (index: number, change: Record<string, unknown> = {}) => ({
  index,
  input: `/dev/video${index}`,
  verdict: 'ok',
  frameAgeMs: 31,
  delayMs: 70,
  darts: 20,
  unseen: 0,
  fitMm: 0.6,
  drift: { checkedAt: new Date(Date.now() - 120_000).toISOString(), mm: 0.3, error: null },
  stopped: false,
  error: null,
  ...change,
})
const health = (cameras: unknown[]) => ({
  receivedAt: new Date().toISOString(),
  fps: 29.6,
  calibratedAt: '2026-12-03T18:20:00Z',
  detectorFailures: 0,
  detectorError: null,
  detectorErrorAt: null,
  cameras,
})
const SCENES = {
  before: null,
  ok: health([camera(0), camera(1), camera(2)]),
  moved: health([
    camera(0),
    camera(1),
    camera(2, { verdict: 'moved', drift: { checkedAt: new Date().toISOString(), mm: 2.4, error: null } }),
  ]),
}

async function online(page: Page, cameraHealth: unknown) {
  await page.route('**/api/boards', async route => {
    const res = await route.fetch()
    const body = (await res.json()) as { boards: Record<string, unknown>[] }
    body.boards = body.boards.map((b, i) =>
      i === 0 ? { ...b, online: true, bridgeVersion: '0.20.0', bmReachable: true, cameraHealth } : b,
    )
    await route.fulfill({ response: res, json: body })
  })
  await page.route(/\/api\/boards\/[^/]+\/status$/, route =>
    route.fulfill({ json: { status: 'Throw', running: true, event: 'Throw detected' } }),
  )
}

for (const [scene, cameraHealth] of Object.entries(SCENES)) {
  for (const [view, name] of [
    [VIEW.wide, 'desktop'],
    [VIEW.phone, 'phone'],
  ] as const) {
    if (scene === 'ok' && name === 'phone') continue
    test(`Cameras card, ${scene}, ${name}`, async ({ browser }) => {
      const { ctx, page } = await open(browser, 'admin', view)
      await online(page, cameraHealth)
      await page.goto('/#/settings/boards')
      const card = page.getByRole('region', { name: 'Cameras' })
      await card.scrollIntoViewIfNeeded()
      await card.getByText('CAM 3').scrollIntoViewIfNeeded()
      if (cameraHealth) {
        const line = card.getByRole('status')
        await expect(line).toContainText(scene === 'moved' ? 'Camera 3 may have moved' : 'Cameras OK')
        await line.scrollIntoViewIfNeeded()
      }
      await shot(page, `camera-health/${scene}-${name}.png`)
      await ctx.close()
    })
  }
}
