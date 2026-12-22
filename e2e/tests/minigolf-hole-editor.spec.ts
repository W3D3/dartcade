import type { Page } from '@playwright/test'
import { test, expect } from '../fixtures/auth.js'
import { LOADS_3D } from '../fixtures/minigolf.js'
import { TIMEOUT } from '../fixtures/timeouts.js'

const lane = {
  id: 'new',
  name: 'Editor lane',
  par: 2,
  outline: [
    [0, 0],
    [600, 0],
    [600, 2000],
    [0, 2000],
  ],
  walls: [],
  bumpers: [],
  slopes: [],
  tee: [300, 1750],
  cup: { at: [300, 300], r: 80 },
}

/** A course point (mm) on the editor canvas, in page pixels. */
async function onCanvas(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.locator('[aria-label="Hole canvas"] svg').evaluate(
    (svg, [x, y]) => {
      const p = new DOMPoint(x, y).matrixTransform((svg as SVGSVGElement).getScreenCTM()!)
      return { x: p.x, y: p.y }
    },
    [x, y],
  )
}

test('an admin draws on a hole, undoes, and test-putts it', async ({ adminPage: page }, testInfo) => {
  // The putting bot alone plays 20 rounds of 3D physics, ~20 s on a loaded machine
  test.setTimeout(90_000)
  const hole = await page.request.post('/api/minigolf/holes?official=true', { data: { hole: lane } })
  expect(hole.ok()).toBeTruthy()
  const { id } = (await hole.json()) as { id: string }
  const course = await page.request.post('/api/minigolf/courses?official=true', {
    data: { name: 'Editor course', description: '', difficulty: 1, holeIds: [id] },
  })
  const { id: courseId } = (await course.json()) as { id: string }

  await page.goto(`/#/admin/minigolf/holes/${id}?course=${courseId}`)
  await expect(page.getByText('Hole 1 of 1')).toBeVisible(LOADS_3D)
  await expect(page.getByTestId('hole-3d')).toBeVisible(LOADS_3D)
  const elements = page.getByRole('region', { name: 'Elements' })

  // A wall, dragged across the lane
  await page.keyboard.press('w')
  const from = await onCanvas(page, 100, 1200)
  const to = await onCanvas(page, 400, 1200)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 5 })
  await page.mouse.up()
  await expect(elements.getByText('Wall 1')).toBeVisible()

  // A bumper and a hill, clicked on
  await page.keyboard.press('b')
  const b = await onCanvas(page, 300, 900)
  await page.mouse.click(b.x, b.y)
  await expect(elements.getByText('Bumper 1')).toBeVisible()
  await page.keyboard.press('r')
  const hill = await onCanvas(page, 300, 1500)
  await page.mouse.click(hill.x, hill.y)
  await expect(elements.getByText('Hill')).toBeVisible()
  await page.getByLabel('Show height map').check()
  await page.screenshot({ path: testInfo.outputPath('hole-editor.png') })

  // Undo takes the hill away; the rest stays, and is saved
  await page.keyboard.press('Control+z')
  await expect(elements.getByText('Hill')).toHaveCount(0)
  await expect(elements.getByText('Bumper 1')).toBeVisible()
  await expect(page.getByText(/^Saved /)).toBeVisible({ timeout: TIMEOUT.short })
  await page.screenshot({ path: testInfo.outputPath('hole-editor-undone.png') })

  await page.getByRole('button', { name: 'Test putt' }).click()
  const dialog = page.getByRole('dialog', { name: 'Test putt' })
  await expect(dialog.getByTestId('strokes')).toHaveText('Strokes 0')
  await expect(dialog.getByTestId('hole-3d')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('test-putt.png') })
  await dialog.getByRole('button', { name: 'Close' }).click()

  // Test the hole: the bot plays it in a worker while the editor stays usable (a par change keeps the test)
  const bot = page.getByRole('region', { name: 'Test the hole' })
  await bot.getByRole('button', { name: 'Test the hole' }).click()
  await expect(bot.getByRole('progressbar')).toBeVisible()
  await page.getByRole('button', { name: 'Lower par' }).click()
  await expect(page.getByTestId('par')).toHaveText('1')
  await expect(bot.getByTestId('bot-reached')).toHaveText(/^Cup reachable · \d+ of 20$/, { timeout: 60_000 })
  await bot.screenshot({ path: testInfo.outputPath('test-the-hole.png') })
  const suggested = (await bot.getByTestId('bot-par').textContent())?.replace(/\D/g, '')
  await bot.getByRole('button', { name: 'Use as par' }).click()
  await expect(page.getByTestId('par')).toHaveText(suggested ?? '')
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('par')).toHaveText('1')

  // The draft survives a reload, once the par edits are saved
  await expect(page.getByText(/^Saved /)).toBeVisible({ timeout: TIMEOUT.short })
  await page.reload()
  await expect(elements.getByText('Wall 1')).toBeVisible()
  await expect(elements.getByText('Bumper 1')).toBeVisible()
})

test('an admin discards their changes to a hole', async ({ adminPage: page }, testInfo) => {
  const hole = await page.request.post('/api/minigolf/holes?official=true', { data: { hole: lane } })
  const { id } = (await hole.json()) as { id: string }
  await page.goto(`/#/admin/minigolf/holes/${id}`)
  const discard = page.getByRole('button', { name: 'Discard changes' })
  const elements = page.getByRole('region', { name: 'Elements' })
  await expect(page.getByTestId('par')).toHaveText('2', LOADS_3D)
  await expect(discard).toBeDisabled()

  await page.getByRole('button', { name: 'Raise par' }).click()
  await page.keyboard.press('b')
  const b = await onCanvas(page, 300, 900)
  await page.mouse.click(b.x, b.y)
  await expect(elements.getByText('Bumper 1')).toBeVisible()
  await expect(discard).toBeEnabled()
  await page.screenshot({ path: testInfo.outputPath('discard-button.png') })

  // Cancel keeps the edits
  await discard.click()
  const dialog = page.getByRole('dialog', { name: 'Discard your changes to this hole?' })
  await page.screenshot({ path: testInfo.outputPath('discard-dialog.png') })
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByTestId('par')).toHaveText('3')

  // Discard returns the hole as opened, and undo has nothing left
  await discard.click()
  await dialog.getByRole('button', { name: 'Discard' }).click()
  await expect(page.getByTestId('par')).toHaveText('2')
  await expect(elements.getByText('Bumper 1')).toHaveCount(0)
  await expect(page.getByText('Changes discarded')).toBeVisible()
  await expect(discard).toBeDisabled()
  await expect(page.getByRole('button', { name: /^Undo/ })).toBeDisabled()

  // ...and that is what was saved
  await expect(page.getByText(/^Saved /)).toBeVisible({ timeout: TIMEOUT.short })
  await page.reload()
  await expect(page.getByTestId('par')).toHaveText('2')
  await expect(elements.getByText('Bumper 1')).toHaveCount(0)
})
