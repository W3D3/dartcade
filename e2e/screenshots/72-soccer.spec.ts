import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot, hostLobby, addGuest, dart, startLobbyGame, entryMode, openHash, BASE } from './helpers.js'

// Dart Soccer (behind gamemode.soccer.enabled, on for the admin): the setup, the match with the ball,
// a ball won back, defending, the result, the details page and the big screen. docs/soccer/<scene>-<size>.png

// One running game per account: the scenes take turns
test.describe.configure({ mode: 'serial' })

const BULL = 'Outer bull, 25'
/** The header's keypad toggle: "Enter" on a desktop, "Enter darts by number" on a phone. */
const keypad = (page: Page) => page.getByRole('button', { name: /^(Enter|Enter darts by number)$/ }).click()

/** Darts by label, "next" for Next player, "finish" for Finish game. */
async function play(page: Page, steps: string[]): Promise<void> {
  for (const step of steps) {
    if (step === 'next') await page.getByRole('button', { name: 'Next player' }).click()
    else if (step === 'finish') await page.getByRole('button', { name: 'Finish game' }).click()
    else await dart(page, step)
  }
}

// The admin wins the ball and leads 3-0; Lena throws wide; the admin's next turn has D16 (a goal) and S20
const OPEN = [BULL, 'D20', 'D5', 'next', 'S1', 'next']
const PLAYED = [...OPEN, 'D16', 'S20']
const BALL_WON = [...PLAYED, 'next', BULL, 'D20']
const DEFEND = [BULL, 'D20', 'next', 'S3']
// First to 5: the admin's run (D16 again is no goal), Lena's bullseye wins it back and scores, then the admin's bull and the winner
const RESULT = [...OPEN, 'D16', 'D8', 'D16', 'next', 'Bull, 50', 'Bull, 50', 'S1', 'next', BULL, 'D12', 'finish']
const SOCCER = (config: object = {}) => ({
  gameId: 'soccer',
  config: { goals: 10, unique: true, format: 'singles', bullOff: 'off', ...config },
})

/** Ends the account's running games through the API (a failed scene leaves one, and it blocks the next start). */
async function endGames(page: Page): Promise<void> {
  const { sessions } = (await (await page.request.get('/api/sessions')).json()) as { sessions: { id: string; status: string }[] }
  for (const g of sessions.filter(g => g.status === 'active'))
    await page.request.delete(`/api/sessions/${g.id}`, { headers: { Origin: BASE } })
}

async function startSoccer(page: Page, config: object = {}): Promise<string> {
  await endGames(page)
  const lobby = await hostLobby(page, 'Dart Soccer', SOCCER(config))
  await addGuest(page, lobby, 'Lena')
  const sessionId = await startLobbyGame(page, lobby)
  await keypad(page)
  return sessionId
}

for (const [view, size] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`Dart Soccer setup, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await page.goto('/#/play')
    // A card on a desktop, a chip on a phone; the page remembers the game picked last
    const setup = page.getByRole('heading', { name: 'Dart Soccer', level: 2 })
    if (!(await setup.isVisible()))
      await page
        .locator('main')
        .getByRole('button', { name: /^Dart Soccer(:|$)/ })
        .filter({ visible: true })
        .first()
        // A phone's chip row scrolls sideways: the chip may sit past its edge
        .click({ force: true })
    await expect(setup).toBeVisible()
    await expect(page.getByText('First to').first()).toBeVisible()
    await shot(page, `soccer/setup-${size}.png`)
    await ctx.close()
  })

  for (const [scene, steps, text] of [
    ['played', PLAYED, 'A double or bullseye not scored yet = goal'],
    ['ballwon', BALL_WON, 'Ball won'],
    ['defend', DEFEND, 'Bull or bullseye wins the ball'],
  ] as const) {
    test(`Dart Soccer match ${scene}, ${size}`, async ({ browser }) => {
      const { ctx, page } = await open(browser, 'admin', view)
      await startSoccer(page)
      await play(page, steps)
      await entryMode(page, 'Board')
      // A phone's header toggle is an icon button
      const phoneBoard = page.getByRole('button', { name: 'Enter darts on the board' })
      if (await phoneBoard.isVisible()) await phoneBoard.click()
      await expect(page.getByText(text).first()).toBeVisible()
      await shot(page, `soccer/match-${scene}-${size}.png`)
      await endGames(page)
      await ctx.close()
    })
  }

  test(`Dart Soccer result and details, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    const sessionId = await startSoccer(page, { goals: 5 })
    await play(page, RESULT)
    await expect(page.getByText('Full time').first()).toBeVisible()
    await shot(page, `soccer/result-${size}.png`)
    await openHash(page, `/stats/history/${sessionId}`)
    await expect(page.getByRole('region', { name: 'Goal by goal' })).toBeVisible({ timeout: 30_000 })
    await shot(page, `soccer/details-${size}.png`, { fullPage: true })
    await ctx.close()
  })
}

// The big screen of the admin's board, view only. The stack has no bridge: the socket is given the board as online
test('Dart Soccer big screen', async ({ browser }) => {
  const LANDSCAPE = { width: 1920, height: 1080, scale: 1 }
  const { ctx, page } = await open(browser, 'admin', LANDSCAPE)
  await startSoccer(page)
  await play(page, PLAYED)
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
  await page.goto(`/#/big-screen/${boards.boards[0].id}`)
  await page.reload()
  await expect(page.frameLocator('iframe').first().locator('body')).toBeVisible()
  await page.waitForTimeout(3500)
  await shot(page, 'soccer/big-screen.png')
  await endGames(page)
  await ctx.close()
})
