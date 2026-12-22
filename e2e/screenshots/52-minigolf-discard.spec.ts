import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The hole editor's Discard changes: the button once the hole differs from how it was opened, and
// its confirm dialog; docs/minigolf-editor/. The editor isn't made for phones (it shows a banner there).

const lane = {
  id: 'new',
  name: 'Discard lane',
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

test('minigolf editor: discard changes', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.desktop)
  const res = await page.request.post('/api/minigolf/holes?official=true', { data: { hole: lane } })
  const { id } = (await res.json()) as { id: string }
  await page.goto(`/#/admin/minigolf/holes/${id}`)
  const discard = page.getByRole('button', { name: 'Discard changes' })
  await expect(discard).toBeDisabled()
  await shot(page, 'minigolf-editor/discard-clean-desktop.png', { settle: 2500 })

  await page.getByRole('button', { name: 'Raise par' }).click()
  await expect(discard).toBeEnabled()
  await shot(page, 'minigolf-editor/discard-button-desktop.png', { settle: 1500 })

  await discard.click()
  await expect(page.getByRole('dialog', { name: 'Discard your changes to this hole?' })).toBeVisible()
  await shot(page, 'minigolf-editor/discard-dialog-desktop.png', { settle: 600 })
  await ctx.close()
})
