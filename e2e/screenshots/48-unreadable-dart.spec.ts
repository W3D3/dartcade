import { test, expect } from '@playwright/test'
import type { WebSocketRoute } from '@playwright/test'
import { VIEW, open, shot, hostLobby, startLobbyGame, endGame, X01 } from './helpers.js'

// The stack has no bridge: the game socket is passed through and the notice the server sends for a
// dart it couldn't read is pushed into it here.
for (const [view, name] of [
  [VIEW.desktop, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`unreadable dart notice on the match screen, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    const lobby = await hostLobby(page, 'Unreadable dart lobby', X01())
    let client: WebSocketRoute | null = null
    await page.routeWebSocket(/\/ws\?/, ws => {
      client = ws
      ws.connectToServer()
    })
    await startLobbyGame(page, lobby)
    await expect.poll(() => client).not.toBeNull()
    client!.send(JSON.stringify({ type: 'notice', code: 'unreadable_dart', boardId: 'b' }))
    await expect(page.getByText("Dart couldn't be read.")).toBeVisible()
    await shot(page, `unreadable-dart/match-${name}.png`)
    await page.setViewportSize({ width: VIEW.desktop.width, height: VIEW.desktop.height })
    await endGame(page)
    await ctx.close()
  })
}
