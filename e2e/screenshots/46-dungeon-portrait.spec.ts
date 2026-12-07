import { test, expect, type Locator, type Page } from '@playwright/test'
import { addGuest, boardDart, endActiveGames, hostLobby, leaveLobby, open, shot, startLobbyGame } from './helpers.js'

// Dungeons & Darts in portrait (taller than wide: phones, tablets held upright, an upright monitor):
// every screen fits the viewport height. Nothing scrolls the page or the screen, the board is a
// square on screen and never under another element, and Undo/Next are reachable. The same walk
// runs on the landscape and wide sizes the wide-monitor test covers, so a portrait change can't
// break them. Shots (DUNGEON_PORTRAIT_SHOTS=1) go to docs/dungeon-portrait/.
const SIZES = [
  ['360x640', { width: 360, height: 640 }],
  ['390x844', { width: 390, height: 844 }],
  ['768x1024', { width: 768, height: 1024 }],
  ['1024x1366', { width: 1024, height: 1366 }],
  ['1280x600', { width: 1280, height: 600 }],
  ['1920x1080', { width: 1920, height: 1080 }],
  ['2560x1080', { width: 2560, height: 1080 }],
] as const
const CLASSES = ['brawler', 'archer', 'mage', 'guardian']
const GUESTS = ['Lena', 'Tom', 'Ada']

async function fits(page: Page, where: string): Promise<void> {
  await page.waitForTimeout(400)
  const r = await page.evaluate(() => {
    const doc = document.scrollingElement ?? document.documentElement
    const root = document.querySelector('[data-testid^="dungeon-"]')
    const main = root?.closest('main') ?? root
    const board = document.querySelector('svg[aria-label="Dartboard"]')?.getBoundingClientRect() ?? null
    const next = [...document.querySelectorAll('button')].find(b => /^(Next|Finish|End turn)/.test(b.textContent?.trim() ?? ''))
    const nb = next?.getBoundingClientRect() ?? null
    return {
      page: doc.scrollHeight - doc.clientHeight,
      sideways: doc.scrollWidth - doc.clientWidth,
      screen: main ? main.scrollHeight - main.clientHeight : 0,
      hpClipped: [...document.querySelectorAll<HTMLElement>('[data-testid="hp-text"]')].filter(
        t => t.scrollWidth > (t.parentElement?.clientWidth ?? 0) + 1,
      ).length,
      board: board && { top: board.top, bottom: board.bottom, left: board.left, right: board.right, w: board.width, h: board.height },
      next: nb && { top: nb.top, bottom: nb.bottom },
      width: innerWidth,
      height: innerHeight,
    }
  })
  expect.soft(r.page, `${where}: the page does not scroll`).toBeLessThanOrEqual(0)
  expect.soft(r.hpClipped, `${where}: no HP number is wider than its bar`).toBe(0)
  expect.soft(r.sideways, `${where}: the page does not scroll sideways`).toBeLessThanOrEqual(0)
  expect.soft(r.screen, `${where}: the screen does not scroll`).toBeLessThanOrEqual(1)
  if (r.board && r.board.w > 0) {
    const portrait = r.width < r.height
    expect.soft(r.board.top, `${where}: the board starts on screen`).toBeGreaterThanOrEqual(0)
    expect.soft(r.board.bottom, `${where}: the board ends on screen`).toBeLessThanOrEqual(r.height)
    expect.soft(r.board.right, `${where}: the board is not cropped sideways`).toBeLessThanOrEqual(r.width)
    expect.soft(Math.abs(r.board.w - r.board.h), `${where}: the board is square`).toBeLessThanOrEqual(2)
    if (portrait)
      expect.soft(r.board.w, `${where}: the board is big enough to hit (${Math.round(r.board.w)}px)`).toBeGreaterThanOrEqual(100)
  }
  if (r.next) expect.soft(r.next.bottom, `${where}: Next is on screen`).toBeLessThanOrEqual(r.height)
}

// Darts while the room still takes them: a kill ends a fight at once, and the screen after it has no board
async function throwDarts(page: Page, labels: string[]): Promise<void> {
  for (const label of labels) {
    if (!(await page.getByRole('application', { name: 'Dartboard' }).isVisible())) return
    await boardDart(page, label)
  }
}

async function click(page: Page, button: Locator): Promise<void> {
  if (await button.isVisible()) await button.click({ timeout: 2000 }).catch(() => undefined)
}

// No box over another: the board's rectangle holds no other button or plate (portrait stacks them)
async function boardClear(page: Page, where: string): Promise<void> {
  const clash = await page.evaluate(() => {
    const board = document.querySelector('svg[aria-label="Dartboard"]')?.getBoundingClientRect()
    if (!board) return []
    const hit = (r: DOMRect) => r.left < board.right - 4 && r.right > board.left + 4 && r.top < board.bottom - 4 && r.bottom > board.top + 4
    if (innerWidth > innerHeight) return []
    return [...document.querySelectorAll('[data-testid="enemy"],[data-testid="hero"],[data-testid="visit-row"],button')]
      .filter(el => !el.closest('svg') && !el.closest('[aria-label="Dartboard"]') && hit(el.getBoundingClientRect()))
      .map(el => (el.getAttribute('data-testid') ?? el.textContent?.trim() ?? '').slice(0, 30))
  })
  expect.soft(clash, `${where}: nothing sits over the board`).toEqual([])
}

let stuck: () => Promise<void> = async () => {}
test.afterEach(async ({}, info) => {
  if (info.status !== 'passed') await stuck()
})

for (const heroes of [2, 4]) {
  for (const [label, size] of SIZES) {
    test(`every screen fits ${label} with ${heroes} heroes`, async ({ browser }) => {
      test.setTimeout(600_000)
      const { ctx, page } = await open(browser, 'admin', { ...size, scale: 1 })
      // A stuck step fails in seconds with the screen it is stuck on, instead of at the test's timeout
      page.setDefaultTimeout(15_000)
      stuck = async () => void (await page.screenshot({ path: `/tmp/fit228-stuck-${label}-${heroes}.png` }).catch(() => undefined))
      await page.setViewportSize({ width: 1280, height: 800 })
      await endActiveGames(page)
      await leaveLobby(page)
      await page.setViewportSize(size)
      const lobby = await hostLobby(page, "Admin's dungeon", { gameId: 'dungeon', config: { difficulty: 'easy', floors: 9 } })
      for (const g of GUESTS.slice(0, heroes - 1)) await addGuest(page, lobby, g)
      await startLobbyGame(page, lobby)
      await expect(page.getByTestId('dungeon-party')).toBeVisible()
      for (const cls of CLASSES.slice(0, heroes))
        await page
          .locator(`[data-class="${cls}"]`)
          .getByRole('button', { name: /^Pick for/ })
          .click()
      await page.getByRole('button', { name: 'Start run' }).click()
      const seen = new Set<string>()
      const shots = process.env.DUNGEON_PORTRAIT_SHOTS && heroes === 4 && ['360x640', '390x844', '768x1024'].includes(label)
      for (let step = 0; step < 300; step++) {
        const s = await page
          .locator(
            '[data-testid="dungeon-battle"],[data-testid="dungeon-treasure"],[data-testid="dungeon-rest"],[data-testid="dungeon-event"],[data-testid="dungeon-end"],[data-testid="dungeon-summary"],[data-testid="dungeon-map"]',
          )
          .first()
          .getAttribute('data-testid')
        const boss = await page.getByTestId('dungeon-boss').isVisible()
        const key = boss ? 'boss-intro' : s!
        if (!seen.has(key)) {
          seen.add(key)
          await fits(page, key)
          await boardClear(page, key)
          if (shots) await shot(page, `dungeon-portrait/${key.replace('dungeon-', '')}-${label}.png`)
        }
        if (s === 'dungeon-summary') break
        if (boss) await page.getByRole('button', { name: 'Fight', exact: true }).click()
        else if (s === 'dungeon-map') {
          // every living hero votes left, the last vote enters the room
          for (let h = 0; h < heroes && (await page.getByTestId('dungeon-map').isVisible()); h++) {
            const side = page.locator('[data-side="left"]').filter({ visible: true }).first()
            await click(page, side)
            await click(page, page.getByRole('button', { name: /Next|Finish/ }).first())
            await page.waitForTimeout(400)
          }
        } else if (s === 'dungeon-battle' && !seen.has('thrown')) {
          seen.add('thrown')
          await throwDarts(page, ['T19'])
          await fits(page, 'battle after one dart')
          await throwDarts(page, ['T19', 'T19'])
          await fits(page, 'battle after three darts')
          await boardClear(page, 'battle after three darts')
          if (shots) await shot(page, `dungeon-portrait/battle-three-darts-${label}.png`)
        } else if (s === 'dungeon-rest' && !seen.has('rest-thrown')) {
          seen.add('rest-thrown')
          await throwDarts(page, ['S5', 'S5', 'S5'])
          await fits(page, 'rest after three darts')
        } else if (['dungeon-battle', 'dungeon-treasure', 'dungeon-rest', 'dungeon-event'].includes(s!))
          await click(page, page.getByRole('button', { name: 'DEV: resolve this room', exact: true }))
        else await click(page, page.getByRole('button', { name: /Next|Finish/ }).first())
      }
      expect([...seen]).toEqual(expect.arrayContaining(['dungeon-map', 'dungeon-battle', 'dungeon-summary']))
      // The walk is checked; a stuck clean-up must not fail it (the next run starts with one too)
      await endActiveGames(page).catch(() => undefined)
      await leaveLobby(page).catch(() => undefined)
      await ctx.close()
    })
  }
}
