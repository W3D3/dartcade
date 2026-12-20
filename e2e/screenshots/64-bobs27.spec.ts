import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot, hostLobby, addGuest, dart, startLobbyGame, entryMode, openHash, BASE } from './helpers.js'

// Bob's 27 (behind gamemode.bobs27.enabled, on for the admin): the setup, a round where a miss would put
// the guest out, the result and the details page. docs/bobs27/<scene>-<size>.png

// One running game per account: the scenes take turns
test.describe.configure({ mode: 'serial' })

/** The header's keypad toggle: "Enter" on a desktop, "Enter darts by number" on a phone. */
const keypad = (page: Page) => page.getByRole('button', { name: /^(Enter|Enter darts by number)$/ }).click()

/** Ends the account's running games through the API (the helper's End button is a desktop one). */
async function endGames(page: Page): Promise<void> {
  const { sessions } = (await (await page.request.get('/api/sessions')).json()) as { sessions: { id: string; status: string }[] }
  for (const g of sessions.filter(g => g.status === 'active'))
    await page.request.delete(`/api/sessions/${g.id}`, { headers: { Origin: BASE } })
}

/** Darts by label, "next" for Next player, "finish" for Finish game. */
async function play(page: Page, steps: string[]): Promise<void> {
  for (const step of steps) {
    if (step === 'next') await page.getByRole('button', { name: 'Next player' }).click()
    else if (step === 'finish') await page.getByRole('button', { name: 'Finish game' }).click()
    else await dart(page, step)
  }
}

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
// Without the bull round: Phil goes out on D5, the admin plays every round to the end
const RESULT = [
  ...['D1', 'D1', 'next', 'next', 'D2', 'next', 'next', 'next', 'next', 'D4', 'D4', 'D4', 'next', 'next', 'D5', 'next', 'next'],
  ...Array.from({ length: 14 }, (_, i) => [`D${i + 6}`, 'next']).flat(),
  'D20',
  'D20',
  'S20',
  'finish',
]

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

  test(`Bob's 27 match, a miss would put Phil out, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await endGames(page)
    const lobby = await hostLobby(page, "Bob's 27", { gameId: 'bobs27', config: {} })
    await addGuest(page, lobby, 'Phil')
    await startLobbyGame(page, lobby)
    await keypad(page)
    await play(page, DANGER)
    await entryMode(page, 'Board')
    await expect(page.getByText('Miss = out').first()).toBeVisible()
    await shot(page, `bobs27/match-2p-${size}-danger.png`)
    await endGames(page)
    await ctx.close()
  })
}

test("Bob's 27 result and details, desktop", async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  await endGames(page)
  const lobby = await hostLobby(page, "Bob's 27", { gameId: 'bobs27', config: { bull: false } })
  await addGuest(page, lobby, 'Phil')
  const sessionId = await startLobbyGame(page, lobby)
  await keypad(page)
  await play(page, RESULT)
  await expect(page.getByText('Out on D5').first()).toBeVisible()
  await shot(page, 'bobs27/result-2p-desktop.png')
  await openHash(page, `/stats/history/${sessionId}`)
  await expect(page.getByRole('region', { name: 'Round by round' })).toBeVisible()
  await shot(page, 'bobs27/details-desktop.png', { fullPage: true })
  await ctx.close()
})
