import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot, hostLobby, addGuest, dart, startLobbyGame, openHash, entryMode, leaveLobby, BASE } from './helpers.js'

// Bomb Defusal (behind gamemode.defuse.enabled, on in the screenshot stack), the artboards Defuse-Solo, -Coop,
// -Cut, -Bust, -Phone, -Boom, -Defused and FX-Defuse-Boom, FX-Defuse-Defused: the setup, a bomb being cut, the
// visit that cut a wire, a bust, no outshot, a yellow wire, co-op, the callouts, both results and the details page. docs/defuse/<scene>-<size>.png

test.describe.configure({ mode: 'serial' })

// Every number fixed, so the scenes throw the same darts at the same wires: grey 32, blue 40, yellow 51
const BOMB = (o: object = {}) => ({
  difficulty: 'custom',
  custom: {
    wires: ['grey', 'blue', 'blue', 'grey', 'yellow', 'blue'],
    colours: [],
    ranges: { grey: { min: 32, max: 32 }, blue: { min: 40, max: 40 }, yellow: { min: 51, max: 51 } },
    timeS: 240,
    ...o,
  },
  penaltyS: 15,
  bullValue: '25_50',
})

const keypad = (page: Page) => page.getByRole('button', { name: /^(Enter|Enter darts by number)$/ }).click()
const next = (page: Page) => page.getByRole('button', { name: /^(Next player|Skip to next|Next|Finish game)/ }).click()

async function endGames(page: Page): Promise<void> {
  const { sessions } = (await (await page.request.get('/api/sessions')).json()) as { sessions: { id: string; status: string }[] }
  for (const g of sessions.filter(g => g.status === 'active'))
    await page.request.delete(`/api/sessions/${g.id}`, { headers: { Origin: BASE } })
}

async function bomb(page: Page, guests: string[] = [], config: object = BOMB()): Promise<string> {
  await endGames(page)
  const lobby = await hostLobby(page, 'Bomb Defusal', { gameId: 'defuse', config })
  for (const name of guests) await addGuest(page, lobby, name)
  const id = await startLobbyGame(page, lobby)
  await keypad(page)
  return id
}

for (const [view, size] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`Bomb Defusal setup, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    // The scenes before leave a game and a lobby behind: neither may cover the Play page
    await endGames(page)
    await leaveLobby(page)
    await page.goto('/#/play')
    // A card on a desktop, a chip on a phone (the card is there too, hidden)
    await page
      .locator('main')
      .getByRole('button', { name: /^Bomb Defusal(:|$)/ })
      .filter({ visible: true })
      .first()
      .click()
    await expect(page.getByText('Bust penalty').first()).toBeVisible()
    await page.getByRole('radio', { name: 'Normal' }).click()
    await shot(page, `defuse/setup-${size}.png`)
    await page.getByRole('radio', { name: 'Custom' }).click()
    await expect(page.getByText('Wire 1').first()).toBeVisible()
    await shot(page, `defuse/setup-custom-${size}.png`, { fullPage: size === 'phone' })
    await ctx.close()
  })

  test(`Bomb Defusal solo, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await bomb(page)
    // Defuse-Solo: wire 1 cut and taken out, S17 at the blue 40
    await dart(page, 'D16')
    await next(page)
    await dart(page, 'S17')
    await entryMode(page, 'Board')
    await shot(page, `defuse/match-1p-${size}.png`)
    await ctx.close()
  })
}

for (const [view, size] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`Bomb Defusal cut and bust, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await bomb(page)
    // Defuse-Cut: D16 cuts the grey 32 and ends the visit
    await dart(page, 'D16')
    await expect(page.getByRole('region', { name: /^Wire cut 1 of/ })).toBeVisible()
    await entryMode(page, 'Board')
    await shot(page, `defuse/match-1p-${size}-cut.png`)
    await entryMode(page, 'Enter')
    // Defuse-Bust: on the blue 40, S20 S20 reaches 0 on a single, the blue wire needs a double
    await next(page)
    await dart(page, 'S20')
    await dart(page, 'S20')
    await entryMode(page, 'Board')
    await shot(page, `defuse/match-1p-${size}-bust.png`)
    await ctx.close()
  })
}

for (const [view, size] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`Bomb Defusal no outshot, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await bomb(page)
    // D16 cuts the grey 32; S20 S1 leave 19 on the blue 40: no one dart finishes it, so the visit is over
    await dart(page, 'D16')
    await next(page)
    await dart(page, 'S20')
    await dart(page, 'S1')
    await expect(page.getByRole('region', { name: /^No outshot/ })).toBeVisible()
    await entryMode(page, 'Board')
    await shot(page, `defuse/match-1p-${size}-noout.png`)
    await ctx.close()
  })
}

test('Bomb Defusal yellow wire, desktop', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  await bomb(page, [], BOMB({ wires: ['yellow', 'blue', 'grey', 'grey'] }))
  // The yellow 51: S11 leaves 40, a double out
  await dart(page, 'S11')
  await entryMode(page, 'Board')
  await shot(page, 'defuse/match-1p-desktop-yellow.png')
  await ctx.close()
})

test('Bomb Defusal co-op, desktop', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  await bomb(page, ['Anna', 'Max'])
  await dart(page, 'D16')
  await next(page)
  await dart(page, 'D20')
  await next(page)
  await dart(page, 'S18')
  await entryMode(page, 'Board')
  await shot(page, 'defuse/match-3p-desktop.png')
  await ctx.close()
})

test('Bomb Defusal defused: the callout, the result and the details', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  const id = await bomb(page)
  // A cut ends the visit: one wire a visit, the yellow 51 in two darts
  for (const visit of [['D16'], ['D20'], ['D20'], ['D16'], ['S11', 'D20']]) {
    for (const d of visit) await dart(page, d)
    await next(page)
  }
  await dart(page, 'D20')
  await page.waitForTimeout(3200)
  await shot(page, 'defuse/callout-defused-desktop.png', { animations: 'allow', settle: 0 })
  await page.keyboard.press('Escape')
  await next(page)
  await expect(page.getByRole('heading', { name: 'Bomb defused' })).toBeVisible()
  await shot(page, 'defuse/result-defused-desktop.png')
  await openHash(page, `#/stats/history/${id}`)
  await expect(page.getByRole('region', { name: 'The wires' })).toBeVisible()
  await shot(page, 'defuse/details-desktop.png', { fullPage: true })
  await ctx.close()
})

for (const [view, size] of [
  [VIEW.wide, 'desktop'],
  [VIEW.phone, 'phone'],
] as const) {
  test(`Bomb Defusal boom, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    // A minute on the clock and four busts of 15 s: the fourth sets it off
    await bomb(page, [], BOMB({ timeS: 60 }))
    for (let i = 0; i < 3; i++) {
      await dart(page, 'T20')
      await next(page)
    }
    await dart(page, 'D16')
    await next(page)
    await dart(page, 'S20')
    await dart(page, 'T20')
    await page.waitForTimeout(2600)
    await shot(page, `defuse/callout-boom-${size}.png`, { animations: 'allow', settle: 0 })
    await page.keyboard.press('Escape')
    // A bust that sets it off is a visit like any other: the takeout ends the game
    await next(page)
    await expect(page.getByRole('heading', { name: 'Boom' })).toBeVisible()
    await shot(page, `defuse/result-boom-${size}.png`, { fullPage: size === 'phone' })
    await ctx.close()
  })
}
