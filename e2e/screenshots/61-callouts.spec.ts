import { test, expect } from '@playwright/test'
import type { BrowserContext, Frame, Page } from '@playwright/test'
import { VIEW, open, shot, hostLobby, addGuest, X01, startLobbyGame, endActiveGames, dart, entryMode } from './helpers.js'

// docs/animations/<callout>-<view>-<ms>ms.jpg: the callouts (canvas page Callouts) at four moments each, on a
// phone, a desktop and the big screen, plus the reduced-motion frame. One game of 301, first to 2: Phil's
// 180, a 121 checkout for the leg, then a 180 and a 121 checkout for the match.
const FRAMES = {
  max: [650, 1000, 1400, 2600],
  leg: [500, 900, 1750, 2600],
  match: [450, 1800, 2700, 3700],
} as const
type Kind = keyof typeof FRAMES
const BIG = { width: 1920, height: 1080 }

// Each callout ends itself after its length; the shots hold it, seek its CSS animations, then tap it away
const holdCallouts = (ctx: BrowserContext) =>
  ctx.addInitScript(() => {
    const set = window.setTimeout
    const lengths = [4600, 4200, 6600]
    window.setTimeout = ((f: () => void, ms?: number) => (lengths.includes(ms ?? 0) ? 0 : set(f, ms))) as typeof setTimeout
  })

async function seek(target: Page | Frame, ms: number): Promise<void> {
  await target.evaluate(t => {
    for (const a of document.getAnimations()) {
      a.pause()
      a.currentTime = t
    }
  }, ms)
}

const VISITS: { darts: string[]; then: 'Next player' | 'Next leg' | null; callout?: Kind }[] = [
  { darts: ['T20', 'T20', 'T20'], then: 'Next player', callout: 'max' },
  { darts: ['S1', 'S1', 'S1'], then: 'Next player' },
  { darts: ['T20', 'T11', 'D14'], then: 'Next leg', callout: 'leg' },
  { darts: ['S1', 'S1', 'S1'], then: 'Next player' },
  { darts: ['T20', 'T20', 'T20'], then: 'Next player', callout: 'max' },
  { darts: ['S1', 'S1', 'S1'], then: 'Next player' },
  { darts: ['T20', 'T11', 'D14'], then: null, callout: 'match' },
]

/** Plays the game on `page` and shoots each kind of callout once, as `target` (in `watch`) shows it. */
async function play(page: Page, watch: Page, target: Page | Frame, view: string, reduced: boolean): Promise<void> {
  const shotKinds = new Set<Kind>()
  for (const v of VISITS) {
    await page.bringToFront()
    for (const d of v.darts) await dart(page, d)
    if (v.callout) {
      await expect(target.locator(`[data-callout="${v.callout}"]`)).toBeVisible()
      if (!shotKinds.has(v.callout)) {
        shotKinds.add(v.callout)
        await watch.bringToFront()
        for (const ms of FRAMES[v.callout]) {
          await seek(target, ms)
          await shot(watch, `animations/${v.callout}-${view}-${ms}ms.jpg`, { animations: 'allow', settle: 100 })
        }
        if (reduced) {
          await watch.emulateMedia({ reducedMotion: 'reduce' })
          await seek(target, 2000)
          await shot(watch, `animations/${v.callout}-${view}-reduced-motion.jpg`, { animations: 'allow', settle: 100 })
          await watch.emulateMedia({ reducedMotion: 'no-preference' })
        }
      }
      // The tap that ends a callout is its own: the button under it is pressed only after it is gone
      for (const t of new Set<Page | Frame>([page, target])) {
        const layer = t.locator('[data-callout]')
        if (await layer.isVisible()) await layer.click()
      }
      await page.bringToFront()
    }
    if (v.then) await page.getByRole('button', { name: v.then, exact: true }).click()
  }
}

async function startGame(page: Page, name: string): Promise<void> {
  const lobby = await hostLobby(page, name, X01({ startScore: 301, firstTo: 2 }))
  await addGuest(page, lobby, 'Michael')
  await startLobbyGame(page, lobby)
  await page.reload()
  await entryMode(page, 'Enter')
}

for (const [view, size] of [
  ['desktop', VIEW.desktop],
  ['phone', VIEW.phone],
] as const) {
  test(`the callouts, ${view}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'phil', size)
    await holdCallouts(ctx)
    await startGame(page, `Callouts ${view}`)
    await play(page, page, page, view, true)
    await endActiveGames(page)
    await ctx.close()
  })
}

test('the callouts on the big screen', async ({ browser }) => {
  test.setTimeout(300_000)
  const { ctx, page } = await open(browser, 'admin', VIEW.desktop)
  await holdCallouts(ctx)
  await startGame(page, 'Big screen callouts')
  // The admin has a board, so the game opens on it
  await page.getByRole('button', { name: 'Enter', exact: true }).click()
  const boards = (await (await page.request.get('/api/boards')).json()) as { boards: { id: string }[] }
  // The board's screen follows the game while the host throws from another tab
  const big = await ctx.newPage()
  await big.setViewportSize(BIG)
  await big.goto(`/#/big-screen/${boards.boards[0].id}`)
  await expect(big.frameLocator('iframe').first().locator('body')).toBeVisible()
  await big.waitForTimeout(3000)
  const frame = big.frames().find(f => f !== big.mainFrame())!
  await play(page, big, frame, 'bigscreen', false)
  await endActiveGames(page)
  await ctx.close()
})

// docs/animations/settings-*.jpg: each callout's switch, in Game preferences and in the game's settings drawer
test('the callout switches', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'phil', VIEW.desktop)
  await page.goto('/#/settings/game')
  await expect(page.getByText('Match won animation')).toBeVisible()
  await shot(page, 'animations/settings-game-preferences.jpg')
  await startGame(page, 'Callout switches')
  await page.getByRole('button', { name: 'Game settings' }).first().click()
  await expect(page.getByRole('dialog').getByText('Match won animation')).toBeVisible()
  await shot(page, 'animations/settings-drawer.jpg')
  await endActiveGames(page)
  await ctx.close()
})
