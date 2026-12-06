import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The Dungeon content pages under the admin hub; docs/dungeon-admin/<scene>-<size>.png. Against the
// stack's own backend: the form is simulated for real and nothing is saved.
for (const [name, view] of [
  ['desktop', { ...VIEW.wide, height: 1900 }],
  ['phone', { ...VIEW.phone, height: 3400 }],
] as const) {
  test(`the segments page, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await page.goto('/#/admin')
    await expect(page.getByText('Content, art, animations, sounds and testing')).toBeVisible()
    if (name === 'desktop') await shot(page, `dungeon-admin/hub-${name}.png`)

    await page.goto('/#/admin/dungeon/segments')
    await expect(page.getByTestId('content-status')).toContainText('Nothing saved')
    await page.getByLabel('Effect 1 value').fill('25')
    await page.getByRole('button', { name: /^Stone Wall/ }).click()
    await page.getByRole('button', { name: 'Add effect' }).click()
    await page.getByLabel('Effect 2', { exact: true }).selectOption('heal')
    await page.getByLabel('Effect 2 value').fill('5')
    await page.getByTestId('board-item').selectOption('stoneWall')
    await page.getByRole('button', { name: 'Simulate' }).click()
    await expect(page.getByTestId('sim-result')).toBeVisible()
    await page.getByText('Sample run, visit by visit').click()
    await shot(page, `dungeon-admin/segments-${name}.png`)

    // a value out of bounds: the problem shows and nothing can be saved or run
    await page.getByLabel('Effect 2 value').fill('900')
    await expect(page.getByText('heal must be 0 to 200').first()).toBeVisible()
    if (name === 'desktop') await shot(page, `dungeon-admin/segments-problem-${name}.png`)
    await ctx.close()
  })
}

for (const [name, view] of [
  ['desktop', { ...VIEW.wide, height: 2200 }],
  ['phone', { ...VIEW.phone, height: 5200 }],
] as const) {
  test(`the enemies page, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await page.goto('/#/admin/dungeon/enemies')
    await expect(page.getByTestId('content-status')).toContainText('Nothing saved')
    // The Warden: its rhythm with a block and a summon move, the preview's rounds and lab links
    await page.getByRole('button', { name: /^Dungeon Warden/ }).click()
    await page.getByLabel('HP', { exact: true }).fill('420')
    await page.getByLabel('Move 2 block').fill('60')
    await page.getByRole('button', { name: 'Simulate' }).click()
    await expect(page.getByTestId('sim-result')).toBeVisible()
    await shot(page, `dungeon-admin/enemies-${name}.png`)
    await ctx.close()
  })
}
