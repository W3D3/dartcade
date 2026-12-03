import { test, expect, type Page } from '@playwright/test'
import { VIEW, mockLabAdmin, open, shot } from './helpers.js'

// The Dungeon playground's animation lab (#/admin/dungeon?tab=animations); docs/dungeon-lab/<scene>-<size>.png.
// Client only, so the only answers it needs are the signed-in admin's (mockLabAdmin): the scene works against
// any served frontend, with or without a backend.
const SCENES = [
  ['desktop', { ...VIEW.wide, height: 1500 }],
  ['tablet', { ...VIEW.tablet, height: 1500 }],
] as const

const step = async (page: Page, n: number) => {
  for (let i = 0; i < n; i++) await page.getByRole('button', { name: 'Step' }).click()
}

for (const [name, view] of SCENES) {
  test(`the animation lab, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, null, view)
    await mockLabAdmin(page)
    await page.goto('/#/admin/dungeon')
    await page.getByRole('link', { name: 'Animations' }).click()
    const lab = page.getByTestId('animation-lab')
    await expect(lab).toBeVisible()
    await expect(page).toHaveURL(/tab=animations/)
    await shot(page, `dungeon-lab/list-${name}.png`)

    // a hit effect, frozen a few frames in: the crit on the first enemy at 2x zoom
    await lab.locator('[data-id="fx.crit"]').click()
    await step(page, 14)
    await expect(page.getByTestId('lab-readout')).toContainText('frame 14')
    await shot(page, `dungeon-lab/effect-${name}.png`)

    // the same frame at 2× zoom: the stage keeps its layout and the box scrolls
    await page.getByRole('group', { name: 'Zoom' }).getByRole('button', { name: '2×' }).click()
    await shot(page, `dungeon-lab/zoom-${name}.png`)
    await page.getByRole('group', { name: 'Zoom' }).getByRole('button', { name: '1×' }).click()

    // a visit's darts popping one by one: paused on the second dart, the first one stacked in This visit
    await lab.locator('[data-id="pop.visit"]').click()
    await page.getByRole('button', { name: 'Replay' }).click()
    await page.getByRole('button', { name: 'Pause' }).click()
    await step(page, 120)
    await expect(page.getByTestId('visit-row')).toHaveCount(2)
    await expect(page.getByTestId('dart-pop')).toBeVisible()
    await shot(page, `dungeon-lab/pop-${name}.png`)

    // the sequence builder: a hit, a burn, an attack
    for (const id of ['fx.hit', 'fx.burn', 'attack.boneSlash']) {
      await lab.locator(`[data-id="${id}"]`).click()
      await page.getByRole('button', { name: 'Add to sequence' }).click()
    }
    await expect(page.getByTestId('lab-sequence').locator('li')).toHaveCount(3)
    await page.getByRole('button', { name: 'Play sequence' }).click()
    await page.getByRole('button', { name: 'Pause' }).click()
    await shot(page, `dungeon-lab/sequence-${name}.png`)
    await ctx.close()
  })
}
