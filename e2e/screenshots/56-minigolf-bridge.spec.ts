import { test, expect } from '@playwright/test'
import { VIEW, docPath, open, shot } from './helpers.js'

// Minigolf items: a bridge up the lane in the hole editor (selected, with its Properties), the
// Bridge tool's panel, and a test putt rolling over it in 3D; docs/minigolf-items/.
// ITEMS_SHOTS=before takes the editor alone, for the code before the Bridge tool.

const before = process.env.ITEMS_SHOTS === 'before'

const lane = {
  id: 'new',
  name: 'Over the bridge',
  par: 3,
  outline: [
    [0, 0],
    [1400, 0],
    [1400, 3200],
    [0, 3200],
  ],
  walls: [],
  bumpers: [
    { at: [350, 1800], r: 60 },
    { at: [1050, 1800], r: 60 },
  ],
  slopes: [],
  items: [{ bridge: { from: [700, 2600], to: [700, 1000], width: 160, height: 120, ramp: 400, rails: true } }],
  tee: [700, 3000],
  cup: { at: [700, 350], r: 80 },
}

test('minigolf editor: a bridge', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  const res = await page.request.post('/api/minigolf/holes?official=true', { data: { hole: lane } })
  const { id } = (await res.json()) as { id: string }
  await page.goto(`/#/admin/minigolf/holes/${id}`)
  await expect(page.getByRole('img', { name: '3D preview' })).toBeVisible()

  if (before) {
    await shot(page, 'minigolf-items/bridge-editor-before-wide.png', { settle: 2500 })
    await ctx.close()
    return
  }

  await page
    .getByRole('region', { name: 'Elements' })
    .getByRole('button', { name: /Bridge/ })
    .click()
  await expect(page.getByRole('region', { name: 'Properties' }).getByText('Ramps (mm)')).toBeVisible()
  await page.getByRole('button', { name: 'Bridge (G)' }).scrollIntoViewIfNeeded()
  await shot(page, 'minigolf-items/bridge-editor-wide.png', { settle: 2500 })

  await page.getByRole('button', { name: 'Bridge (G)' }).click()
  await expect(page.getByText('A raised track with a ramp at each end.')).toBeVisible()
  await shot(page, 'minigolf-items/bridge-tool-wide.png', { settle: 1000 })

  await page.getByRole('button', { name: 'Test putt' }).click()
  const dialog = page.getByRole('dialog', { name: 'Test putt' })
  await expect(dialog).toBeVisible()
  await page.waitForTimeout(2500)
  // A dart on the 20 at 0.89 of the double wire's radius: about 80% power, straight up the lane and over the deck
  const board = await dialog.getByLabel('Dartboard').boundingBox()
  if (!board) throw new Error('no dartboard')
  const wire = board.width / 2.3
  await page.mouse.click(board.x + board.width / 2, board.y + board.height / 2 - 0.89 * wire)
  // Mid-roll: the chase camera low behind the ball on the deck
  await page.waitForTimeout(1000)
  await page.screenshot({ path: docPath('minigolf-items/bridge-putt-wide.png') })
  await ctx.close()
})
