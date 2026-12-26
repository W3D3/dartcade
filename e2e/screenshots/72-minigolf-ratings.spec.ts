import { test, expect } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { BASE, VIEW, api, hostLobby, leaveLobby, open, openHash, shot, startLobbyGame, userId, type View, type Who } from './helpers.js'
import { TIMEOUT } from '../fixtures/timeouts.js'

// Minigolf course ratings (minigolf.ratings.enabled): Michael, Phil and Gerwyn each finish a short
// game on Luke's course; the win screen asks how it was (desktop, phone, thanked), the browse card
// shows the average, Luke sees every count on the Create page and in the course editor, and a
// moderator sees who rated. docs/minigolf-ratings/<scene>-<size>.png

const LANE = {
  id: 'lane',
  name: 'Long lane',
  par: 2,
  outline: [
    [0, 0],
    [500, 0],
    [500, 3000],
    [0, 3000],
  ],
  walls: [],
  bumpers: [],
  slopes: [],
  tee: [250, 2750],
  cup: { at: [250, 300], r: 80 },
}

const prompt = (page: Page) => page.getByRole('region', { name: 'Rate this course' })

/** `who` hosts a solo game on the course and putts until it ends on the win screen. */
async function playToTheEnd(browser: Browser, who: Who, view: View, course: string) {
  const s = await open(browser, who, view)
  const lobby = await hostLobby(s.page, `${who}'s lobby`, { gameId: 'minigolf', config: { course, maxStrokes: 3 } })
  const session = await startLobbyGame(s.page, lobby)
  const board = s.page.locator('[aria-label="Dartboard"]')
  const done = s.page.getByText('How was this course?')
  await expect(board).toBeVisible({ timeout: TIMEOUT.long })
  for (let putt = 0; putt < 3 && !(await done.isVisible()); putt++) {
    // The board takes the aim once the last roll has settled: aim again until it shows
    await expect(async () => {
      const box = (await board.boundingBox())!
      await s.page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.3)
      await expect(s.page.getByLabel('Tries')).toContainText('S20', { timeout: 2000 })
    }).toPass({ timeout: 40_000 })
    await s.page.getByRole('button', { name: 'Shoot' }).click()
    // Rolled: the tries are empty again for the next putt, or the game is over
    await expect(done.or(s.page.getByLabel('Tries').filter({ hasNotText: 'S20' }))).toBeVisible({ timeout: 40_000 })
  }
  await expect(done).toBeVisible({ timeout: 40_000 })
  return { ...s, session }
}

const stars = (page: Page, n: number) => prompt(page).getByRole('button', { name: `${n} stars` })

test('minigolf ratings: the prompt after a game, the cards, the author and the moderators', async ({ browser }) => {
  test.setTimeout(420_000)
  const luke = await open(browser, 'luke', VIEW.desktop)
  const a = api(luke.page)
  const lukeId = await userId(luke.page)
  // The Create page is the admins' by default: Luke gets it for these shots only
  const boss = await open(browser, 'admin', VIEW.desktop)
  await api(boss.page).put('/api/admin/flags/create.enabled', { mode: 'users', userIds: [lukeId] })
  // A rerun on a kept stack starts from a fresh course
  for (const c of (await a.get('/api/minigolf/courses')).courses as {
    id: string
    ownerUserId: string | null
    published: { name: string } | null
  }[])
    if (c.ownerUserId === lukeId && c.published?.name === 'Garage links')
      await luke.page.request.delete(`/api/minigolf/courses/${c.id}`, { headers: { Origin: BASE } })
  const hole = await a.post('/api/minigolf/holes', { hole: LANE })
  const course = await a.post('/api/minigolf/courses', {
    name: 'Garage links',
    description: 'One long lane past the workbench',
    difficulty: 1,
    holeIds: [hole.id],
  })
  await a.post(`/api/minigolf/courses/${course.id}/publish?visibility=public`)

  const [michael, phil, gerwyn] = await Promise.all(
    (['michael', 'phil', 'gerwyn'] as const).map(who => playToTheEnd(browser, who, VIEW.desktop, course.id)),
  )
  await shot(michael.page, 'minigolf-ratings/prompt-desktop.png', { settle: 1500 })

  // The same game on Michael's phone asks too: the prompt remembers per device until he answers
  const phone = await open(browser, 'michael', VIEW.phone)
  await openHash(phone.page, `/session/${michael.session}`)
  await expect(prompt(phone.page)).toBeVisible({ timeout: TIMEOUT.long })
  await shot(phone.page, 'minigolf-ratings/prompt-phone.png', { settle: 1500 })
  await phone.ctx.close()

  await stars(phil.page, 5).click()
  await stars(gerwyn.page, 4).click()
  await stars(michael.page, 5).click()
  await expect(prompt(michael.page)).toContainText('Thanks for rating!')
  await shot(michael.page, 'minigolf-ratings/prompt-thanks-desktop.png', { settle: 1000 })

  // The details page: your rating, to change
  await openHash(michael.page, `/stats/history/${michael.session}`)
  await expect(michael.page.getByRole('region', { name: 'Rate this course' })).toContainText('Your rating')
  await michael.page.getByRole('region', { name: 'Rate this course' }).scrollIntoViewIfNeeded()
  await shot(michael.page, 'minigolf-ratings/details-desktop.png')
  for (const s of [michael, phil, gerwyn]) {
    await leaveLobby(s.page)
    await s.ctx.close()
  }

  // The browse card, for someone who hasn't played it
  for (const [size, view] of [
    ['desktop', VIEW.desktop],
    ['phone', VIEW.phone],
  ] as const) {
    const admin = await open(browser, 'admin', view)
    await openHash(admin.page, '/minigolf/browse')
    await expect(admin.page.getByText('4.7 (3)')).toBeVisible()
    if (size === 'phone') await admin.page.getByText('4.7 (3)').scrollIntoViewIfNeeded()
    await shot(admin.page, `minigolf-ratings/browse-${size}.png`)
    await admin.ctx.close()
  }

  // Luke: the Create page and the course editor show every count
  await openHash(luke.page, '/create')
  await expect(luke.page.getByText('3 ratings')).toBeVisible()
  await luke.page.getByText('3 ratings').scrollIntoViewIfNeeded()
  await shot(luke.page, 'minigolf-ratings/create-desktop.png')
  const lukePhone = await open(browser, 'luke', VIEW.phone)
  await openHash(lukePhone.page, '/create')
  await expect(lukePhone.page.getByText('★ 4.7')).toBeVisible()
  await shot(lukePhone.page, 'minigolf-ratings/create-phone.png')
  await lukePhone.ctx.close()
  await openHash(luke.page, `/minigolf/courses/${course.id}`)
  await expect(luke.page.getByRole('region', { name: 'Ratings' })).toBeVisible()
  await shot(luke.page, 'minigolf-ratings/editor-desktop.png', { settle: 1500 })
  await luke.ctx.close()
  await boss.page.request.delete('/api/admin/flags/create.enabled', { headers: { Origin: BASE } })
  await boss.ctx.close()

  // A moderator sees who rated, and can take a rating out
  for (const [size, view] of [
    ['desktop', VIEW.desktop],
    ['phone', VIEW.phone],
  ] as const) {
    const admin = await open(browser, 'admin', view)
    await openHash(admin.page, '/admin/minigolf/reports')
    await admin.page.getByRole('button', { name: /Garage links/ }).click()
    await expect(admin.page.getByRole('list', { name: 'Who rated Garage links' })).toContainText('Michael')
    await admin.page.getByRole('region', { name: 'Course ratings' }).scrollIntoViewIfNeeded()
    await shot(admin.page, `minigolf-ratings/moderation-${size}.png`)
    await admin.ctx.close()
  }
})
