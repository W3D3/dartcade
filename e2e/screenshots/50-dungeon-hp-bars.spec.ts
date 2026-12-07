import { test, expect, type Page } from '@playwright/test'
import { addGuest, boardDart, endActiveGames, hostLobby, leaveLobby, open, shot, startLobbyGame } from './helpers.js'

// docs/dungeon-hp-bars/: the battle screen's HP bars with the numbers inside, on a desktop, a phone
// and the big screen. HP_BARS_SUFFIX=before|after names the files (before = main's frontend).
const SUFFIX = process.env.HP_BARS_SUFFIX ?? 'after'
const VIEWS = [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const

async function toBattle(page: Page): Promise<void> {
  for (let i = 0; i < 40; i++) {
    if (await page.getByTestId('dungeon-battle').isVisible()) return
    const side = page.locator('[data-side="left"]').filter({ visible: true }).first()
    if (await side.isVisible()) await side.click({ timeout: 2000 }).catch(() => undefined)
    const nextBtn = page.getByRole('button', { name: /Next|Fight|Finish/ }).first()
    if (await nextBtn.isVisible()) await nextBtn.click({ timeout: 2000 }).catch(() => undefined)
    await page.waitForTimeout(500)
  }
  await expect(page.getByTestId('dungeon-battle')).toBeVisible()
}

test('dungeon HP bars', async ({ browser }) => {
  test.setTimeout(300_000)
  const { ctx, page } = await open(browser, 'admin', { ...VIEWS[0][1], scale: 1 })
  await endActiveGames(page)
  await leaveLobby(page)
  const lobby = await hostLobby(page, "Admin's dungeon", { gameId: 'dungeon', config: { difficulty: 'easy', floors: 5 } })
  await addGuest(page, lobby, 'Lena')
  await startLobbyGame(page, lobby)
  for (const cls of ['brawler', 'archer'])
    await page
      .locator(`[data-class="${cls}"]`)
      .getByRole('button', { name: /^Pick for/ })
      .click()
  await page.getByRole('button', { name: 'Start run' }).click()
  await toBattle(page)
  await boardDart(page, 'T19')
  for (const [name, size] of VIEWS) {
    await page.setViewportSize(size)
    await expect(page.getByTestId('dungeon-battle')).toBeVisible()
    await shot(page, `dungeon-hp-bars/battle-${name}-${SUFFIX}.png`)
  }
  const boards = (await (await page.request.get('/api/boards')).json()) as { boards: { id: string }[] }
  await page.routeWebSocket(/\/ws\/board/, ws => {
    const server = ws.connectToServer()
    server.onMessage(m => {
      try {
        const msg = JSON.parse(String(m))
        if (msg.type === 'big_screen') msg.board = { ...msg.board, online: true, status: 'Stopped' }
        ws.send(JSON.stringify(msg))
      } catch {
        ws.send(m)
      }
    })
  })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.goto(`/#/big-screen/${boards.boards[0].id}`)
  await page.reload()
  await expect(page.frameLocator('iframe').first().locator('body')).toBeVisible()
  await page.waitForTimeout(3500)
  await shot(page, `dungeon-hp-bars/big-screen-${SUFFIX}.png`)
  await endActiveGames(page)
  await ctx.close()
})
