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

for (const viewport of VIEWS) {
  for (const game of GAMES) {
    test(`${game.name} ${viewport.width}x${viewport.height}: the board keeps its box while a dart is corrected`, async ({
      authedPage: page,
    }) => {
      await startGame(page, { mode: 'X01', guests: game.guests })
      await page.setViewportSize(viewport)
      await showBoard(page)

      const start = await boxOf(page)
      const unit = start.width / 2.3
      for (const x of [-0.05, 0, 0.05])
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

      await page.getByRole('button', { name: 'Other…' }).click()
      await expect(page.getByRole('button', { name: 'Single 20' })).toBeVisible()
      expect(await boxOf(page), 'every segment open').toEqual(before)

      await page.keyboard.press('Escape')
      await expect(page.locator('[data-dart-selected]')).toHaveCount(0)
      expect(await boxOf(page), 'closed again').toEqual(before)
    })
  }
}
