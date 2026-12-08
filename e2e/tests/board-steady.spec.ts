import { test, expect } from '../fixtures/auth.js'
import { startGame } from '../fixtures/lobby.js'
import type { Page } from '@playwright/test'

// Throwing and correcting darts must not move or resize the board: the correction picker floats over the screen
// and the visit total keeps its size when it celebrates, so neither takes room from it
const VIEWS = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1180, height: 820 },
  { width: 820, height: 1180 },
  { width: 844, height: 390 },
  { width: 390, height: 844 },
]
const GAMES = [
  { name: 'solo', guests: [] },
  { name: 'duel', guests: ['Ben'] },
  { name: 'party', guests: ['Ben', 'Cleo'] },
]

test.use({ reducedMotion: 'reduce' })
// A lobby, three darts and five looks at the board: more than the default 30 s on a busy machine
test.setTimeout(90_000)

const board = (page: Page) => page.getByRole('application', { name: 'Dartboard' })
const boxOf = async (page: Page) => {
  const b = await board(page).boundingBox()
  if (!b) throw new Error('no board')
  return b
}

/** The keypad is the default without a board: the header's toggle (one button on phones) swaps in the board. */
async function showBoard(page: Page) {
  const phone = page.getByRole('button', { name: 'Enter darts on the board' })
  const toggle = page.getByRole('button', { name: 'Board', exact: true })
  await expect(phone.or(toggle)).toBeVisible()
  if (await phone.isVisible()) await phone.click()
  else if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click()
  await expect(board(page)).toBeVisible()
}

/** The correction picker lies clear of the board: a dart can still be tapped or moved there. */
async function pickerClear(page: Page, what: string) {
  const p = (await page.getByRole('dialog', { name: /^Correct dart/ }).boundingBox())!
  const b = await boxOf(page)
  const apart = p.y >= b.y + b.height || p.y + p.height <= b.y || p.x >= b.x + b.width || p.x + p.width <= b.x
  expect(apart, `${what}: picker ${JSON.stringify(p)} over the board ${JSON.stringify(b)}`).toBe(true)
}

for (const viewport of VIEWS) {
  for (const game of GAMES) {
    test(`${game.name} ${viewport.width}x${viewport.height}: the board keeps its box while a dart is corrected`, async ({
      authedPage: page,
    }) => {
      await startGame(page, { mode: 'X01', guests: game.guests })
      await page.setViewportSize(viewport)
      await showBoard(page)
      // Lazy panels (the live coach) arrive after the page: measure once they have
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(500)

      const start = await boxOf(page)
      const unit = start.width / 2.3
      const spot = (x: number, y: number) => ({ x: start.x + start.width / 2 + x * unit, y: start.y + start.height / 2 - y * unit })
      for (const x of [-0.08, 0, 0.08])
        await page.mouse.click(start.x + start.width / 2 + x * unit, start.y + start.height / 2 - 0.6 * unit)
      await expect(page.getByRole('button', { name: /Correct this dart/ })).toHaveCount(3)
      const before = await boxOf(page)
      expect(before, 'darts landed (a 180 celebrates)').toEqual(start)

      await page
        .getByRole('button', { name: /Correct this dart/ })
        .first()
        .click()
      await expect(page.locator('[data-dart-selected]')).toHaveCount(1)
      await expect(page.getByRole('dialog', { name: 'Correct dart 1' })).toBeVisible()
      expect(await boxOf(page), 'quick picks open').toEqual(before)
      await pickerClear(page, 'quick picks')

      // The lens floats over the screen too
      await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2 - 0.6 * unit, { steps: 3 })
      await expect(page.locator('[data-board-lens]')).toBeVisible()
      expect(await boxOf(page), 'lens open').toEqual(before)
      await page.mouse.move(1, 1)

      await page.getByRole('button', { name: 'Other segments' }).click()
      await expect(page.getByRole('button', { name: 'Single 20' })).toBeVisible()
      expect(await boxOf(page), 'every segment open').toEqual(before)
      await pickerClear(page, 'every segment')

      // With the picker open the board still takes taps: another dart's marker picks that dart, a spot moves it
      await page.mouse.click(spot(0, 0.6).x, spot(0, 0.6).y)
      await expect(page.getByRole('dialog', { name: 'Correct dart 2' })).toBeVisible()
      await page.mouse.click(spot(0.4, 0).x, spot(0.4, 0).y)
      await expect(page.getByRole('button', { name: /^Dart 2: S6/ })).toBeVisible()
      await expect(page.locator('[data-dart-selected]')).toHaveCount(0)
      expect(await boxOf(page), 'closed again').toEqual(before)
    })
  }
}

// Nothing in the picker spills out of its box, on the narrowest phones too
for (const viewport of [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`${viewport.width}x${viewport.height}: the correction picker fits its buttons`, async ({ authedPage: page }) => {
    await startGame(page, { mode: 'X01', guests: ['Ben'] })
    await page.setViewportSize(viewport)
    await showBoard(page)
    const start = await boxOf(page)
    const unit = start.width / 2.3
    // A miss and a double: the widest quick picks ("Miss", "D20")
    for (const [x, y] of [
      [0, 1.03],
      [0, 0.975],
      [0, 0.6],
    ])
      await page.mouse.click(start.x + start.width / 2 + x * unit, start.y + start.height / 2 - y * unit)
    await page
      .getByRole('button', { name: /Correct this dart/ })
      .first()
      .click()
    const picker = page.getByRole('dialog', { name: /^Correct dart/ })
    const overflowing = () =>
      picker.evaluate(el =>
        [el, ...el.querySelectorAll('button')].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.outerHTML.slice(0, 80)),
      )
    await expect(picker).toBeVisible()
    expect(await overflowing(), 'quick picks').toEqual([])
    await picker.getByRole('button', { name: 'Other segments' }).click()
    await expect(picker.getByRole('button', { name: 'Single 20' })).toBeVisible()
    expect(await overflowing(), 'every segment').toEqual([])
  })
}
