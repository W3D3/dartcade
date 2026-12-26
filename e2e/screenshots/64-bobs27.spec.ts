import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot, hostLobby, addGuest, dart, startLobbyGame, entryMode, openHash, BASE } from './helpers.js'

// Bob's 27 (behind gamemode.bobs27.enabled, on for the admin), the artboards Bobs27-Solo, -Party, -Phone,
// -Result and -Details: the setup, a game of four with a player who must hit and one out, a duel where a
// miss would put the guest out, a practice game, the result, the details page and the big screen.
// docs/bobs27/<scene>-<size>.png

// One running game per account: the scenes take turns
test.describe.configure({ mode: 'serial' })

const LANDSCAPE = { width: 1920, height: 1080, scale: 1 }

/** The header's keypad toggle: "Enter" on a desktop, "Enter darts by number" on a phone. */
const keypad = (page: Page) => page.getByRole('button', { name: /^(Enter|Enter darts by number)$/ }).click()

/** Ends the account's running games through the API (the helper's End button is a desktop one). */
async function endGames(page: Page): Promise<void> {
  const { sessions } = (await (await page.request.get('/api/sessions')).json()) as { sessions: { id: string; status: string }[] }
  for (const g of sessions.filter(g => g.status === 'active'))
    await page.request.delete(`/api/sessions/${g.id}`, { headers: { Origin: BASE } })
}

/** Darts by label, "next" for Next player (Skip to next alone), "finish" for Finish game. */
async function play(page: Page, steps: string[]): Promise<void> {
  for (const step of steps) {
    // Practice (one player) says Skip to next
    if (step === 'next') await page.getByRole('button', { name: /^(Next player|Skip to next)$/ }).click()
    else if (step === 'finish') await page.getByRole('button', { name: 'Finish game' }).click()
    else await dart(page, step)
  }
}

const hit = (n: number) => [n === 25 ? 'Bull, 50' : `D${n}`, 'next']
const miss = (n: number) => [`S${n === 25 ? 20 : n}`, 'next']
/** A round of the four: the admin, Anna, Max, Lena; a player who is out is skipped. */
const round = (n: number, ...who: ('hit' | 'miss' | 'out')[]) => who.flatMap(w => (w === 'out' ? [] : w === 'hit' ? hit(n) : miss(n)))

// The game of four in round 6: Lena went out on D5, Max is on 9 with D6 worth 12 (must hit), the admin has
// thrown D6 and S6
const PARTY = [
  ...round(1, 'hit', 'hit', 'miss', 'miss'),
  ...round(2, 'hit', 'hit', 'miss', 'miss'),
  ...round(3, 'hit', 'miss', 'hit', 'miss'),
  ...['D4', 'D4', 'D4', 'next'],
  ...round(4, 'hit', 'miss', 'miss'),
  ...round(5, 'hit', 'hit', 'miss', 'miss'),
  'D6',
  'S6',
]

// The admin hits D1 to D4, Phil throws wide: he is on 7, and a miss of D5 would put him out
const DANGER = [
  'D1',
  'next',
  'next',
  'D2',
  'D2',
  'next',
  'next',
  'D3',
  'next',
  'next',
  'D4',
  'D4',
  'D4',
  'next',
  'next',
  'D5',
  'next',
  'S5',
]

// A practice game in round 9: 85 after D9 and S9
const SOLO = [
  ...hit(1),
  ...miss(2),
  ...hit(3),
  ...['D4', 'D4', 'next'],
  ...miss(5),
  ...hit(6),
  ...miss(7),
  ...['D8', 'D8', 'next'],
  'D9',
  'S9',
]

// The whole game of four: Max goes out on D5, Lena hangs on with 1 after D5 and goes out on D6, Anna takes
// it with the bull
const DOUBLE = new Set([4, 9, 15])
const ADMIN_MISSES = new Set([2, 5, 7, 10, 14, 18, 21])
const RESULT = Array.from({ length: 21 }, (_, i) => i + 1).flatMap(r => {
  const t = r === 21 ? 25 : r
  const anna = DOUBLE.has(r) ? [`D${t}`, `D${t}`, 'next'] : hit(t)
  return [...(ADMIN_MISSES.has(r) ? miss(t) : hit(t)), ...anna, ...(r <= 5 ? miss(t) : []), ...(r === 1 ? hit(t) : r <= 6 ? miss(t) : [])]
})
// Anna's bull and two more darts end the game: it waits for Finish
RESULT.splice(-1, 1, 'S20', 'S20', 'finish')

async function fourPlayers(page: Page) {
  await endGames(page)
  const lobby = await hostLobby(page, "Bob's 27", { gameId: 'bobs27', config: {} })
  for (const name of ['Anna', 'Max', 'Lena']) await addGuest(page, lobby, name)
  const sessionId = await startLobbyGame(page, lobby)
  await keypad(page)
  return sessionId
}

for (const [view, size] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`Bob's 27 setup, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await page.goto('/#/play')
    // A card on a desktop, a chip on a phone
    await page
      .locator('main')
      .getByRole('button', { name: /^Bob's 27(:|$)/ })
      .click()
    await expect(page.getByText('Below zero').first()).toBeVisible()
    await shot(page, `bobs27/setup-${size}.png`)
    await ctx.close()
  })
}

test("Bob's 27 result and details", async ({ browser }) => {
  // Four players through every round by keypad
  test.setTimeout(600_000)
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  const sessionId = await fourPlayers(page)
  await play(page, RESULT)
  await expect(page.getByText('Bull with the last visit').first()).toBeVisible()
  await shot(page, 'bobs27/result-4p-desktop.png')
  await openHash(page, `/stats/history/${sessionId}`)
  await expect(page.getByRole('region', { name: 'Double by double' })).toBeVisible()
  await shot(page, 'bobs27/details-desktop.png', { fullPage: true })
  await page.setViewportSize({ width: VIEW.phone.width, height: VIEW.phone.height })
  await shot(page, 'bobs27/details-phone.png', { fullPage: true })
  await ctx.close()
})

test("Bob's 27 practice, desktop", async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  await endGames(page)
  const lobby = await hostLobby(page, "Bob's 27", { gameId: 'bobs27', config: {} })
  await startLobbyGame(page, lobby)
  await keypad(page)
  await play(page, SOLO)
  await entryMode(page, 'Board')
  // The result game above is the admin's best
  await expect(page.getByText('Personal best')).toBeVisible()
  await shot(page, 'bobs27/match-1p-desktop.png')
  await endGames(page)
  await ctx.close()
})

for (const [view, size] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
  [VIEW.tabletPortrait, 'portrait'],
] as const) {
  test(`Bob's 27 game of four, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await fourPlayers(page)
    await play(page, PARTY)
    await entryMode(page, 'Board')
    await expect(page.getByText(/Must hit/).first()).toBeVisible()
    await shot(page, `bobs27/match-4p-${size}.png`)
    if (size === 'desktop') {
      const boards = (await (await page.request.get('/api/boards')).json()) as { boards: { id: string }[] }
      await page.routeWebSocket(/\/ws\/board/, ws => {
        const server = ws.connectToServer()
        server.onMessage(m => {
          const msg = JSON.parse(String(m))
          if (msg.type === 'big_screen') msg.board = { ...msg.board, online: true, status: 'Stopped' }
          ws.send(JSON.stringify(msg))
        })
      })
      await page.setViewportSize({ width: LANDSCAPE.width, height: LANDSCAPE.height })
      await page.goto(`/#/big-screen/${boards.boards[0].id}`)
      await page.reload()
      await expect(
        page
          .frameLocator('iframe')
          .first()
          .getByText(/Must hit/)
          .first(),
      ).toBeVisible()
      await shot(page, 'bobs27/big-screen-4p.png')
    }
    await endGames(page)
    await ctx.close()
  })
}

for (const [view, size] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`Bob's 27 duel, a miss would put Phil out, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await endGames(page)
    const lobby = await hostLobby(page, "Bob's 27", { gameId: 'bobs27', config: {} })
    await addGuest(page, lobby, 'Phil')
    await startLobbyGame(page, lobby)
    await keypad(page)
    await play(page, DANGER)
    await entryMode(page, 'Board')
    await expect(page.getByText('Must hit').first()).toBeVisible()
    await shot(page, `bobs27/match-2p-${size}-danger.png`)
    await endGames(page)
    await ctx.close()
  })
}
