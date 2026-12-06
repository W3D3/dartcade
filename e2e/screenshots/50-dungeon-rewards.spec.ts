import { test, expect } from '@playwright/test'
import { VIEW, mockLabAdmin, open, shot } from './helpers.js'

// The fight rewards, shown in the animation lab (#/admin/dungeon?tab=animations): an elite's artifact pick and a
// dropped segment item to place; docs/dungeon-rewards/<scene>-<size>.png. Client only, like the lab's own scene.
const SCENES = [
  ['desktop', { ...VIEW.wide, height: 1100 }],
  ['phone', VIEW.phone],
] as const

for (const [name, view] of SCENES) {
  test(`the fight rewards, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, null, view)
    await mockLabAdmin(page)
    // the pack art: none, so the artifacts draw as their own pixel art
    await page.route('**/api/dungeon/art', r => r.fulfill({ json: { items: [], max: 0 } }))
    await page.goto('/#/admin/dungeon')
    await page.getByRole('link', { name: 'Animations' }).click()
    const lab = page.getByTestId('animation-lab')
    await expect(lab).toBeVisible()

    await lab.locator('[data-id="screen.elite"]').click()
    await page.getByRole('button', { name: 'Replay' }).click()
    await page.getByRole('button', { name: 'Pause' }).click()
    await page.getByRole('button', { name: 'Step' }).click()
    await expect(page.getByTestId('dungeon-treasure')).toContainText('Elite reward')
    await page.getByTestId('lab-stage').evaluate(el => el.scrollIntoView())
    await shot(page, `dungeon-rewards/elite-reward-${name}.png`)

    await lab.locator('[data-id="screen.place"]').click()
    await page.getByRole('button', { name: 'Replay' }).click()
    await page.getByRole('button', { name: 'Pause' }).click()
    await page.getByRole('button', { name: 'Step' }).click()
    await expect(page.getByTestId('dungeon-place')).toContainText('Segment item found')
    await page.getByTestId('lab-stage').evaluate(el => el.scrollIntoView())
    await shot(page, `dungeon-rewards/segment-item-${name}.png`)
    await ctx.close()
  })
}
