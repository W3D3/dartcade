import { test, expect, type Page } from '@playwright/test'
import { VIEW, dart, docPath, endActiveGames, entryMode, hostLobby, addGuest, leaveLobby, open, startLobbyGame } from './helpers.js'

// The damage popup's burning total (DamageFire, copied from the Fire levels artboard) at each of its
// three levels: docs/dungeon-fire/app-level<n>-<size>.png. One visit is played; the snapshot's trace then
// says the enemy had a little more, a little less, or less than the total, so the same visit reaches 50%,
// 75% and 100% of its HP. Reduced motion, so the fire is its still frame and the shot is the same each run.
const RATIO = { 1: 0.6, 2: 0.8, 3: 1.1 } as const
type Level = keyof typeof RATIO

async function targetHpAt(page: Page, level: () => Level) {
  await page.routeWebSocket(/\/ws\?/, ws => {
    const server = ws.connectToServer()
    ws.onMessage(m => server.send(m))
    server.onMessage(m => {
      try {
        const msg = JSON.parse(String(m))
        const trace = msg.type === 'snapshot' && msg.gameId === 'dungeon' ? msg.game?.trace : null
        if (trace && trace.total > 0) trace.targetHp = Math.round(trace.total / RATIO[level()])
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
  test(`the burning damage total (${name})`, async ({ browser }) => {
    test.setTimeout(180_000)
    const { ctx, page } = await open(browser, 'admin', view)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await endActiveGames(page)
    await leaveLobby(page)
    let level: Level = 1
    await targetHpAt(page, () => level)
    const lobby = await hostLobby(page, "Admin's dungeon", { gameId: 'dungeon', config: { difficulty: 'easy', floors: 5 } })
    await addGuest(page, lobby, 'Lena')
    await startLobbyGame(page, lobby)
    for (const cls of ['brawler', 'archer'])
      await page
        .locator(`[data-class="${cls}"]`)
        .getByRole('button', { name: /^Pick for/ })
        .click()
    await page.getByRole('button', { name: 'Start run' }).click()
    const keypad = page.getByRole('button', { name: 'Enter darts by number' })
    if (name === 'phone' && (await keypad.isVisible())) await keypad.click()
    else await entryMode(page, 'Enter')
    await expect(page.getByTestId('dungeon-battle')).toBeVisible()
    for (const label of ['S20', 'S5', 'S1']) await dart(page, label)
    const card = page.getByTestId('final-damage')
    for (const l of [1, 2, 3] as const) {
      level = l
      await page.reload()
      await expect(card).toHaveAttribute('data-fire', String(l))
      await card.scrollIntoViewIfNeeded()
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(400)
      const box = await card.boundingBox()
      if (!box) throw new Error('no Final damage card')
      // the card with the room its flames burn in
      await page.screenshot({
        path: docPath(`dungeon-fire/app-level${l}-${name}.png`),
        clip: { x: box.x - 30, y: box.y - 62, width: box.width + 60, height: box.height + 72 },
      })
    }
    await endActiveGames(page)
    await leaveLobby(page)
    await ctx.close()
  })
}
