import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// Minigolf items: zones (a speed pad, sand and ice) in the hole editor, the Zone tool's panel, and
// the hole in Test putt's 3D view; docs/minigolf-items/.

const lane = {
  id: 'new',
  name: 'Sand, ice and speed',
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
  items: [
    { zone: { from: [500, 2700], to: [500, 2100], width: 300, surface: 'boost' } },
    { zone: { from: [250, 1700], to: [750, 1700], width: 300, surface: 'ice' } },
    { zone: { from: [500, 1100], to: [500, 700], width: 700, surface: 'sand' } },
  ],
  tee: [500, 3000],
  cup: { at: [500, 350], r: 80 },
}

test('minigolf editor: zones', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  const res = await page.request.post('/api/minigolf/holes', { data: { hole: lane } })
  const { id } = (await res.json()) as { id: string }
  await page.goto(`/#/admin/minigolf/holes/${id}`)
  await expect(page.getByRole('img', { name: '3D preview' })).toBeVisible()

  await page
    .getByRole('region', { name: 'Elements' })
    .getByRole('button', { name: /Speed pad/ })
    .click()
  await expect(page.getByRole('region', { name: 'Properties' }).getByText('Surface')).toBeVisible()
  await page.getByRole('button', { name: 'Zone (Z)' }).scrollIntoViewIfNeeded()
  await shot(page, 'minigolf-items/zones-editor-wide.png', { settle: 2500 })

  await page.getByRole('button', { name: 'Zone (Z)' }).click()
  await expect(page.getByText('A strip of different felt.')).toBeVisible()
  await shot(page, 'minigolf-items/zones-tool-wide.png', { settle: 1000 })

  await page.getByRole('button', { name: 'Test putt' }).click()
  await expect(page.getByRole('dialog', { name: 'Test putt' })).toBeVisible()
  await shot(page, 'minigolf-items/zones-3d-wide.png', { settle: 3000 })
  await ctx.close()
})
