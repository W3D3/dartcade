import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// Minigolf items: a tunnel under a wall in the hole editor (selected), the Tunnel tool's panel, and
// the hole in Test putt's 3D view; docs/minigolf-items/.

const lane = {
  id: 'new',
  name: 'Under the wall',
  par: 2,
  outline: [
    [0, 0],
    [1000, 0],
    [1000, 3200],
    [0, 3200],
  ],
  walls: [
    {
      points: [
        [0, 1600],
        [1000, 1600],
      ],
    },
  ],
  bumpers: [],
  slopes: [],
  items: [{ tunnel: { from: [300, 2100], to: [700, 1100] } }],
  tee: [500, 3000],
  cup: { at: [500, 400], r: 80 },
}

test('minigolf editor: a tunnel', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  const res = await page.request.post('/api/minigolf/holes', { data: { hole: lane } })
  const { id } = (await res.json()) as { id: string }
  await page.goto(`/#/admin/minigolf/holes/${id}`)
  await expect(page.getByRole('img', { name: '3D preview' })).toBeVisible()

  await page
    .getByRole('region', { name: 'Elements' })
    .getByRole('button', { name: /Tunnel/ })
    .click()
  await expect(page.getByRole('region', { name: 'Properties' }).getByText('X and Y move the whole tunnel.')).toBeVisible()
  await page.getByRole('button', { name: 'Tunnel (U)' }).scrollIntoViewIfNeeded()
  await shot(page, 'minigolf-items/tunnel-editor-wide.png', { settle: 2500 })

  await page.getByRole('button', { name: 'Tunnel (U)' }).click()
  await expect(page.getByText('A tunnel under the course.')).toBeVisible()
  await shot(page, 'minigolf-items/tunnel-tool-wide.png', { settle: 1000 })

  await page.getByRole('button', { name: 'Test putt' }).click()
  await expect(page.getByRole('dialog', { name: 'Test putt' })).toBeVisible()
  await shot(page, 'minigolf-items/tunnel-3d-wide.png', { settle: 3000 })
  await ctx.close()
})
