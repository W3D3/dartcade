import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot, type View } from './helpers.js'

// Settings › Boards (Boards, Tablet-Boards, Mobile-Boards, Boards-Single-Offline boards). The stack has no
// bridge, so the first board is answered here as online and listening, or left offline.
// BOARD_SHOTS=before names the files for the code before the redesign.
const PREFIX = process.env.BOARD_SHOTS === 'before' ? 'before' : 'after'

async function firstBoard(page: Page, online: boolean) {
  await page.route('**/api/boards', async route => {
    const res = await route.fetch()
    const body = (await res.json()) as { boards: Record<string, unknown>[] }
    body.boards = body.boards.map((b, i) =>
      i === 0 && online
        ? {
            ...b,
            online: true,
            detectionSource: 'board-manager',
            bmReachable: true,
            bridgeVersion: 'v0.20.0',
            bmVersion: '2.2.0',
            bmUrl: 'http://192.168.1.42:3180',
            ip: '192.168.1.42',
            games: 214,
          }
        : b,
    )
    await route.fulfill({ response: res, json: body })
  })
  await page.route('**/api/boards/*/status', route => route.fulfill({ json: { status: 'Throw', running: true, event: null } }))
  const events = Array.from({ length: 8 }, (_, i) => ({
    at: new Date(Date.UTC(2026, 11, 11, 20, 14, i * 4)).toISOString(),
    kind: i % 4 === 3 ? 'takeout.started' : 'dart.detected',
    data: i % 4 === 3 ? {} : { dart: { segment: { name: 'T20', number: 20, multiplier: 3, bed: 'Triple' }, score: 60 } },
  }))
  await page.route('**/api/boards/*/events', route => route.fulfill({ json: { events: online ? events : [] } }))
}

const scenes: { name: string; view: View; online: boolean }[] = [
  { name: 'desktop', view: VIEW.wide, online: true },
  { name: 'offline', view: VIEW.wide, online: false },
  { name: 'tablet', view: VIEW.tablet, online: true },
  { name: 'phone', view: VIEW.phoneTall, online: true },
]

for (const s of scenes) {
  test(`boards settings: ${s.name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', s.view)
    await firstBoard(page, s.online)
    await page.goto('/#/settings/boards')
    await expect(page.getByRole('button', { name: 'Play on this board' })).toBeVisible()
    await shot(page, `board-settings/${PREFIX}-${s.name}.png`)
    await ctx.close()
  })
}
