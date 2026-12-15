import { test, expect } from '@playwright/test'
import type { BrowserContext, Frame, Page } from '@playwright/test'
import { VIEW, open, shot, hostLobby, addGuest, X01, startLobbyGame, endActiveGames, dart, entryMode } from './helpers.js'

// docs/animations/180-*.png: the 180 callout (artboards FX-180, FX-180-Phone) at four moments of its 4.6 s:
// the cards stamping in with the count, the 180 slamming in, the sparks, the words and the info line.
const FRAMES = [650, 1000, 1400, 2600]
const BIG = { width: 1920, height: 1080, scale: 1 }

// The callout ends itself after 4.6 s; the shots hold it, then seek its CSS animations
const holdCallouts = (ctx: BrowserContext) =>
  ctx.addInitScript(() => {
    const set = window.setTimeout
    window.setTimeout = ((f: () => void, ms?: number) => (ms === 4600 ? 0 : set(f, ms))) as typeof setTimeout
  })

async function seek(target: Page | Frame, ms: number): Promise<void> {
  await target.evaluate(t => {
    for (const a of document.getAnimations()) {
      a.pause()
      a.currentTime = t
    }
  }, ms)
}

async function frames(page: Page, target: Page | Frame, name: string): Promise<void> {
  for (const ms of FRAMES) {
    await seek(target, ms)
    await shot(page, `animations/${name}-${ms}ms.png`, { animations: 'allow', settle: 100 })
  }
}

for (const [name, view] of [
  ['180-desktop', VIEW.desktop],
  ['180-phone', VIEW.phone],
] as const) {
  test(`the 180 callout, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'phil', view)
    await holdCallouts(ctx)
    const lobby = await hostLobby(page, 'Callouts', X01())
    await addGuest(page, lobby, 'Michael')
    await startLobbyGame(page, lobby)
    await page.reload()
    await entryMode(page, 'Enter')
    for (const d of ['T20', 'T20', 'T20']) await dart(page, d)
    await expect(page.locator('[data-callout="max"]')).toBeVisible()
    await frames(page, page, name)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await seek(page, 2300)
    await shot(page, `animations/${name}-reduced-motion.png`, { animations: 'allow', settle: 100 })
    await endActiveGames(page)
    await ctx.close()
  })
}

test('the 180 callout on the big screen', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', BIG)
  await holdCallouts(ctx)
  const lobby = await hostLobby(page, 'Big screen callouts', X01())
  await addGuest(page, lobby, 'Michael')
  await startLobbyGame(page, lobby)
  await page.reload()
  await entryMode(page, 'Enter')
  for (const d of ['T20', 'T20']) await dart(page, d)
  const boards = (await (await page.request.get('/api/boards')).json()) as { boards: { id: string }[] }
  // The board's screen follows the game while the host throws the third dart from another tab
  const big = await ctx.newPage()
  await big.goto(`/#/big-screen/${boards.boards[0].id}`)
  await expect(big.frameLocator('iframe').first().locator('body')).toBeVisible()
  await big.waitForTimeout(3000)
  await page.bringToFront()
  await dart(page, 'T20')
  await big.bringToFront()
  const frame = big.frames().find(f => f !== big.mainFrame())!
  await expect(frame.locator('[data-callout="max"]')).toBeVisible()
  await frames(big, frame, '180-bigscreen')
  await endActiveGames(page)
  await ctx.close()
})
