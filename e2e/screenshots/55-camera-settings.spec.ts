import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The Boards page's Camera settings card for a board scoring from its bridge's own cameras. The stack
// has no bridge, so its report is mocked. docs/camera-settings/<scene>-<size>.png
const report = {
  devices: [
    { input: '/dev/v4l/by-path/platform-xhci-hcd.0-usb-0:1:1.0-video-index0', name: 'Left (USB 1)', calibrated: true },
    { input: '/dev/v4l/by-path/platform-xhci-hcd.0-usb-0:2:1.0-video-index0', name: 'Top (USB 2)', calibrated: true },
    { input: '/dev/v4l/by-path/platform-xhci-hcd.0-usb-0:3:1.0-video-index0', name: 'Right (USB 3)', calibrated: true },
    { input: '/dev/v4l/by-path/platform-xhci-hcd.1-usb-0:1:1.0-video-index0', name: 'HD Webcam', calibrated: false },
  ],
  cameras: [
    '/dev/v4l/by-path/platform-xhci-hcd.0-usb-0:1:1.0-video-index0',
    '/dev/v4l/by-path/platform-xhci-hcd.0-usb-0:2:1.0-video-index0',
    '/dev/v4l/by-path/platform-xhci-hcd.0-usb-0:3:1.0-video-index0',
  ],
  fps: 15,
  lock: true,
  size: '1280x720',
  locks: [
    { input: '/dev/v4l/by-path/platform-xhci-hcd.0-usb-0:1:1.0-video-index0', summary: 'set: exposure, white balance, 50 Hz filter' },
    { input: '/dev/v4l/by-path/platform-xhci-hcd.0-usb-0:2:1.0-video-index0', summary: 'set: exposure, white balance, 50 Hz filter' },
    { input: '/dev/v4l/by-path/platform-xhci-hcd.0-usb-0:3:1.0-video-index0', summary: 'set: exposure · not supported: white balance' },
  ],
  error: null as string | null,
  pending: false,
}

async function cameraBoard(page: Page, cameras = report) {
  await page.route('**/api/boards', async route => {
    const res = await route.fetch()
    const body = (await res.json()) as { boards: Record<string, unknown>[] }
    body.boards = body.boards.map((b, i) => (i === 0 ? { ...b, online: true, bridgeVersion: '0.21.0', detectionSource: 'cameras' } : b))
    await route.fulfill({ response: res, json: body })
  })
  await page.route(/\/api\/boards\/[^/]+\/cameras$/, route => route.fulfill({ json: { cameras } }))
}

for (const [view, name] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`Camera settings card, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await cameraBoard(page)
    await page.goto('/#/settings/boards')
    const card = page.getByRole('region', { name: 'Camera settings' })
    await expect(card).toContainText('HD Webcam')
    await card.scrollIntoViewIfNeeded()
    await shot(page, `camera-settings/card-${name}.png`)
    await ctx.close()
  })
}

test('Camera settings card with a new frame size, after the bridge refused a change, desktop', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  await cameraBoard(page, {
    ...report,
    error: "the camera settings are set on the bridge's machine (a --camera flag or DARTCADE_CAMERA*): change them there",
  })
  await page.goto('/#/settings/boards')
  const card = page.getByRole('region', { name: 'Camera settings' })
  await card.getByRole('button', { name: 'Frame size' }).click()
  await page.getByRole('option', { name: '960 × 540' }).click()
  await expect(card).toContainText('need calibrating again')
  await card.scrollIntoViewIfNeeded()
  await shot(page, 'camera-settings/refused-desktop.png')
  await ctx.close()
})
