import { test, expect } from '@playwright/test'
import { VIEW, docPath, open, shot } from './helpers.js'

// Minigolf items: a loop in the hole editor (selected, with its Properties), the Loop tool's panel,
// and a full putt riding the loop in 3D; docs/minigolf-items/.

const lane = {
  id: 'new',
  name: 'Loop the loop',
  par: 3,
  outline: [
    [0, 0],
    [1000, 0],
    [1000, 3200],
    [0, 3200],
  ],
  walls: [],
  bumpers: [],
  slopes: [],
  items: [{ loop: { at: [400, 1800], dir: [0, -1], radius: 120 } }],
  tee: [400, 3000],
  cup: { at: [560, 400], r: 80 },
}

test('minigolf editor: a loop', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  const res = await page.request.post('/api/minigolf/holes', { data: { hole: lane } })
  const { id } = (await res.json()) as { id: string }
  await page.goto(`/#/admin/minigolf/holes/${id}`)
  await expect(page.getByRole('img', { name: '3D preview' })).toBeVisible()

  await page.getByRole('region', { name: 'Elements' }).getByRole('button', { name: /Loop/ }).click()
  await expect(page.getByRole('region', { name: 'Properties' }).getByText('Radius (mm)')).toBeVisible()
  await page.getByRole('button', { name: 'Loop (L)' }).scrollIntoViewIfNeeded()
  await shot(page, 'minigolf-items/loop-editor-wide.png', { settle: 2500 })

  await page.getByRole('button', { name: 'Loop (L)' }).click()
  await expect(page.getByText('A loop-the-loop.')).toBeVisible()
  await shot(page, 'minigolf-items/loop-tool-wide.png', { settle: 1000 })

  await page.getByRole('button', { name: 'Test putt' }).click()
  const dialog = page.getByRole('dialog', { name: 'Test putt' })
  await expect(dialog).toBeVisible()
  await page.waitForTimeout(2500)
  // A dart on the 20 just inside the double wire: a full putt, straight at the loop
  const board = await dialog.getByLabel('Dartboard').boundingBox()
  if (!board) throw new Error('no dartboard')
  const wire = board.width / 2.3
  await page.mouse.click(board.x + board.width / 2, board.y + board.height / 2 - 0.99 * wire)
  // Mid-roll: the chase camera behind the ball as it goes round
  await page.waitForTimeout(1100)
  await page.screenshot({ path: docPath('minigolf-items/loop-putt-wide.png') })
  await ctx.close()
})
