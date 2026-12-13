import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot, hostLobby, startLobbyGame, endGame, X01 } from './helpers.js'

// A board scoring from the bridge's own cameras (Dartcade Vision), in the match screen's board menu
// and on the Boards page. The stack has no bridge: the first board is answered online on the camera
// source. VISION_SHOTS=before shoots the code before the camera source answered the board's status
// (its bridge answered the status call with an error, 502).
const PREFIX = process.env.VISION_SHOTS === 'before' ? 'before' : 'after'

async function cameraBoard(page: Page) {
  await page.route('**/api/boards', async route => {
    const res = await route.fetch()
    const body = (await res.json()) as { boards: Record<string, unknown>[] }
    body.boards = body.boards.map((b, i) =>
      i === 0 ? { ...b, online: true, detectionSource: 'cameras', bmReachable: null, bridgeVersion: 'v0.21.0', bmVersion: null } : b,
    )
    await route.fulfill({ response: res, json: body })
  })
  await page.route('**/api/boards/*/status', route =>
    PREFIX === 'before'
      ? route.fulfill({ status: 502, json: { error: 'Board Manager request failed' } })
      : route.fulfill({ json: { status: 'Running', running: true, event: null } }),
  )
}

// The match screen reads whether a seat's board is online from the game's snapshots
async function onlineSnapshots(page: Page) {
  await page.routeWebSocket(/\/ws\?/, ws => {
    const server = ws.connectToServer()
    ws.onMessage(m => server.send(m))
    server.onMessage(m => {
      try {
        const msg = JSON.parse(String(m))
        if (msg.type === 'snapshot') for (const seat of msg.seats) seat.boardOnline = true
        ws.send(JSON.stringify(msg))
      } catch {
        ws.send(m)
      }
    })
  })
}

for (const [view, name] of [
  [VIEW.desktop, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`camera board in the match screen's board menu, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    const lobby = await hostLobby(page, 'Vision lobby', X01())
    await cameraBoard(page)
    await onlineSnapshots(page)
    await startLobbyGame(page, lobby)
    await page.reload()
    const menu = page.getByRole('button', { name: /Board Dev Board|Dev Board/ }).first()
    await expect(menu).toBeVisible()
    await page.waitForTimeout(3500)
    await menu.click()
    await expect(page.getByRole('button', { name: 'Reset' })).toBeVisible()
    await shot(page, `vision-boards/${PREFIX}-match-menu-${name}.png`)
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: VIEW.desktop.width, height: VIEW.desktop.height })
    await endGame(page)
    await ctx.close()
  })

  test(`camera board on the Boards page, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', name === 'desktop' ? VIEW.wide : VIEW.phoneTall)
    await cameraBoard(page)
    await page.goto('/#/settings/boards')
    await expect(page.getByRole('button', { name: 'Play on this board' })).toBeVisible()
    await page.waitForTimeout(3500)
    await shot(page, `vision-boards/${PREFIX}-boards-${name}.png`)
    await ctx.close()
  })
}
