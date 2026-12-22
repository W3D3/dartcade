import { test, expect, type Page } from '@playwright/test'
import { VIEW, addGuest, api, dart, endActiveGames, entryMode, hostLobby, leaveLobby, open, openHash, shot, type View } from './helpers.js'
import { MISSIONS, artboardCards, mockList } from './missionFixtures.js'

// Missions part 2: the list, its dialogs, the play screen and the result; docs/missions/<scene>-<size>.png.
// The list is answered here (the artboards' authors and bests, on the definitions in missionFixtures.ts:
// no mission ships in code); the games are real, entered by hand, on a mission the scene makes.

const SIZES: [string, View][] = [
  ['desktop', VIEW.wide],
  ['tablet', VIEW.tablet],
  ['phone', { ...VIEW.phone, height: 1400 }],
]

for (const [size, view] of SIZES) {
  test(`the missions list, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await endActiveGames(page)
    await leaveLobby(page)
    await mockList(page, await artboardCards(page))
    await page.goto('/#/play/missions')
    await expect(page.getByRole('article', { name: 'Tungsten Gauntlet' })).toBeVisible()
    await shot(page, `missions/list-${size}.png`)
    if (size === 'phone') {
      // The phone's card opens the details
      await page
        .getByRole('article', { name: 'Double Trouble Drill' })
        .getByRole('button', { name: 'Double Trouble Drill', exact: true })
        .click()
      await expect(page.getByRole('dialog').getByText('Highscores')).toBeVisible()
      await shot(page, `missions/details-${size}.png`)
    }
    await ctx.close()
  })
}

test('the missions list: filtered, empty, the dialogs', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  await mockList(page, await artboardCards(page))
  await page.goto('/#/play/missions')
  await page.getByRole('group', { name: 'Difficulty' }).getByRole('button', { name: 'Medium' }).click()
  await expect(page.getByRole('article', { name: 'Tungsten Gauntlet' })).toBeHidden()
  await shot(page, 'missions/list-medium-desktop.png')
  await page.getByRole('group', { name: 'Difficulty' }).getByRole('button', { name: 'Any' }).click()
  await page.goto('/#/play/missions/completed')
  await expect(page.getByText("You haven't completed a mission yet")).toBeVisible()
  await shot(page, 'missions/list-empty-desktop.png')

  await page.goto('/#/play/missions')
  await page.getByRole('button', { name: 'Play Double Trouble Drill' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await shot(page, 'missions/start-desktop.png')
  await page.getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('button', { name: 'Double Trouble Drill', exact: true }).click()
  await expect(page.getByRole('dialog').getByText('Highscores')).toBeVisible()
  await shot(page, 'missions/details-desktop.png')
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'More for Double Trouble Drill' }).click()
  await page.getByRole('menuitem', { name: 'Report' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await shot(page, 'missions/report-desktop.png')
  await page.getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('button', { name: 'More for Tungsten Gauntlet' }).click()
  await expect(page.getByRole('menuitem', { name: 'Delete' })).toBeVisible()
  await shot(page, 'missions/owner-menu-desktop.png')
  await page.keyboard.press('Escape')

  // A fresh install has no missions
  await mockList(page, [])
  await page.reload()
  await expect(page.getByText('No missions yet. Build the first one.')).toBeVisible()
  await shot(page, 'missions/list-no-missions-desktop.png')
  await ctx.close()
})

// Darts by hand, each visit closed with Next (the visit's takeout)
async function visits(page: Page, ...vs: string[][]): Promise<void> {
  await expect(page.getByRole('button', { name: 'Enter', exact: true })).toBeVisible()
  await entryMode(page, 'Enter')
  for (const [i, v] of vs.entries()) {
    for (const d of v) await (d === 'BULL' ? page.getByRole('button', { name: 'Bull, 50' }).click() : dart(page, d))
    if (i < vs.length - 1 || v.length === 3)
      await page
        .getByRole('button', { name: /^(Takeout · next visit|Next player)$/ })
        .first()
        .click()
  }
}

// The Tungsten Gauntlet, made through the API for the games below (a fresh install has no missions)
async function gauntletId(page: Page): Promise<string> {
  const mission = MISSIONS.find(m => m.name === 'Tungsten Gauntlet')
  const { id } = (await api(page).post('/api/missions', { mission, visibility: 'private' })) as { id: string }
  return id
}

async function soloMission(page: Page): Promise<string> {
  await endActiveGames(page)
  await leaveLobby(page)
  const { sessionId } = (await api(page).post(`/api/missions/${await gauntletId(page)}/start`, {})) as { sessionId: string }
  await openHash(page, `/session/${sessionId}`)
  return sessionId
}

test('the play screen solo, its sizes, and the result', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  const id = await soloMission(page)
  // Step 1: 170 out (T20 T20 Bull); step 2: a streak of 5 in S20, two of them this visit
  await visits(page, ['T20', 'T20', 'BULL'], ['S20', 'S20', 'S20'], ['S20', 'S20'])
  await entryMode(page, 'Board')
  await expect(page.getByRole('region', { name: /step 2: 5 of 9/ })).toBeVisible()
  await shot(page, 'missions/play-desktop.png')
  for (const [size, view] of [
    ['tablet', VIEW.tablet],
    ['phone', VIEW.phone],
    ['portrait', VIEW.tabletPortrait],
  ] as const) {
    const other = await open(browser, 'admin', view)
    await openHash(other.page, `/session/${id}`)
    await expect(other.page.getByRole('region', { name: /step 2: 5 of 9/ })).toBeVisible()
    await shot(other.page, `missions/play-${size}.png`)
    await other.ctx.close()
  }
  // Finish it: four more S20, then D11 → Bull → D6
  await visits(page, ['S20'], ['S20', 'S20', 'S20'], ['D11', 'BULL', 'D6'])
  await expect(page.getByRole('heading', { name: 'Mission complete' })).toBeVisible()
  await shot(page, 'missions/result-complete-desktop.png')
  await ctx.close()
})

test('a Shanghai out of a window, mid-window', async ({ browser }) => {
  const mission = {
    name: 'Shanghai 2 of 5',
    description: 'Two Shanghais on 20 in five visits.',
    difficulty: 'expert',
    order: 'in_order',
    onFail: 'retry',
    pause: false,
    rankBy: 'time',
    steps: [{ type: 'shanghai', number: 20, visits: 2, inARow: false, outOf: 5 }],
  }
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  await endActiveGames(page)
  await leaveLobby(page)
  const { id } = (await api(page).post('/api/missions', { mission, visibility: 'private' })) as { id: string }
  const { sessionId } = (await api(page).post(`/api/missions/${id}/start`, {})) as { sessionId: string }
  await openHash(page, `/session/${sessionId}`)
  // A Shanghai in any order, then a visit one dart short of one
  await visits(page, ['T20', 'S20', 'D20'], ['S20', 'S1', 'T20'], [])
  await entryMode(page, 'Board')
  const panel = page.getByRole('region', { name: /step 1: 1 of 2/ })
  await expect(panel).toContainText(/Visits\s*2 \/ 5/)
  await shot(page, 'missions/play-window-desktop.png')
  const phone = await open(browser, 'admin', VIEW.phone)
  await openHash(phone.page, `/session/${sessionId}`)
  await expect(phone.page.getByText('attempt 1 · visits 2/5')).toBeVisible()
  await shot(phone.page, 'missions/play-window-phone.png')
  await phone.ctx.close()
  await page.getByRole('button', { name: 'Give up' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Give up' }).click()
  await ctx.close()
})

test('give up', async ({ browser }) => {
  const wide = await open(browser, 'admin', VIEW.wide)
  const id = await soloMission(wide.page)
  await visits(wide.page, ['T20', 'S5', 'S1'])
  await entryMode(wide.page, 'Board')
  await wide.ctx.close()
  const { ctx, page } = await open(browser, 'admin', VIEW.phone)
  await openHash(page, `/session/${id}`)
  await page.getByRole('button', { name: 'Give up' }).click()
  await shot(page, 'missions/give-up-phone.png')
  await page.getByRole('dialog').getByRole('button', { name: 'Give up' }).click()
  await expect(page.getByRole('heading', { name: 'Gave up' })).toBeVisible()
  await expect(page.getByText('Gave up at step 1 of')).toBeVisible()
  await shot(page, 'missions/result-gave-up-phone.png')
  await ctx.close()
})

test('the play screen with three players', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  const lobby = await hostLobby(page, 'Friday darts')
  await addGuest(page, lobby, 'Lena')
  await addGuest(page, lobby, 'Max')
  const { sessionId } = (await api(page).post(`/api/missions/${await gauntletId(page)}/start`, { lobbyId: lobby.id, force: true })) as {
    sessionId: string
  }
  await openHash(page, `/session/${sessionId}`)
  // Admin checks 170 out, Lena and Max start step 1; Admin then two S20s
  await visits(page, ['T20', 'T20', 'BULL'], ['T20', 'S20', 'S10'], ['T19', 'S19', 'S1'], ['S20', 'S20'])
  await entryMode(page, 'Board')
  await expect(page.getByRole('region', { name: 'Other players' })).toBeVisible()
  await shot(page, 'missions/play-multi-desktop.png')
  const phone = await open(browser, 'admin', VIEW.phone)
  await openHash(phone.page, `/session/${sessionId}`)
  await entryMode(phone.page, 'Board')
  await shot(phone.page, 'missions/play-multi-phone.png', { fullPage: true })
  await phone.ctx.close()
  // Everyone gives up in turn: the places
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'Give up' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Give up' }).click()
  }
  await expect(page.getByRole('region', { name: 'Players' })).toBeVisible()
  await shot(page, 'missions/result-multi-desktop.png')
  await leaveLobby(page)
  await ctx.close()
})

// Its own mission, so the scene doesn't depend on the official ones
const STREAK = {
  name: 'Twenty streak',
  description: 'Three twenties in a row, then 60 in a visit.',
  difficulty: 'easy',
  order: 'in_order',
  onFail: 'retry',
  pause: true,
  rankBy: 'time',
  steps: [
    { type: 'hit', targets: ['S20'], hits: 3, inARow: true, order: 'any' },
    { type: 'visits', visits: 1, points: 60, compare: 'at_least', inARow: false },
  ],
}

for (const [size, view] of [
  ['desktop', VIEW.wide],
  ['phone', VIEW.phone],
] as const) {
  test(`correcting a dart, ${size}`, async ({ browser }) => {
    // The darts go in by hand on a wide screen (the phone's header has no Enter toggle)
    const wide = await open(browser, 'admin', VIEW.wide)
    await endActiveGames(wide.page)
    await leaveLobby(wide.page)
    const { id } = (await api(wide.page).post('/api/missions', { mission: STREAK, visibility: 'private' })) as { id: string }
    const { sessionId } = (await api(wide.page).post(`/api/missions/${id}/start`, {})) as { sessionId: string }
    await openHash(wide.page, `/session/${sessionId}`)
    // The board read the second twenty as a 1: the streak is reset
    await visits(wide.page, ['S20', 'S1'])
    await entryMode(wide.page, 'Board')
    await wide.ctx.close()
    const { ctx, page } = await open(browser, 'admin', view)
    await openHash(page, `/session/${sessionId}`)
    const slot = page.getByRole('button', { name: /^Dart 2: .*Correct this dart/ })
    await expect(slot).toContainText('Reset')
    await slot.click()
    const popover = page.getByRole('dialog', { name: 'Correct dart 2' })
    await expect(popover).toBeVisible()
    await shot(page, `missions/correct-${size}.png`)
    await popover.getByRole('button', { name: /^S20/ }).click()
    // As if the twenty had been read: the streak stands at 2 of 3
    await expect(page.getByRole('button', { name: /^Dart 2: .*Correct this dart/ })).toContainText('+1')
    await expect(page.getByRole('region', { name: /step 1: 2 of 3/ })).toBeVisible()
    await shot(page, `missions/corrected-${size}.png`)
    // endActiveGames ends a game with its End button; a mission has Give up
    await page.getByRole('button', { name: 'Give up' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Give up' }).click()
    await ctx.close()
  })
}
