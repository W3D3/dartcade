import { test, expect, type Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The desktop side nav folds to the tablet's icon rail and back (SidebarToggle), remembered on this
// device; tablets keep the rail whatever was stored. docs/sidebar/<state>-<page>.png.

const DESKTOP = { width: 1440, height: 900, scale: 1 }
const PAGES: [name: string, hash: string][] = [
  ['home', '/'],
  ['play', '/play'],
  ['stats', '/stats'],
  ['settings', '/settings'],
  ['create', '/create'],
  ['admin', '/admin'],
]

const mainNav = (page: Page) => page.locator('nav[aria-label="Main"]:visible')

async function noSideScroll(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(over, 'no horizontal page scroll').toBeLessThanOrEqual(0)
}

test('desktop side nav, expanded and collapsed', async ({ browser }) => {
  test.setTimeout(180_000)
  const { ctx, page } = await open(browser, 'admin', DESKTOP)
  for (const state of ['expanded', 'collapsed'] as const) {
    if (state === 'collapsed') {
      const toggle = page.getByRole('button', { name: 'Collapse sidebar' })
      await toggle.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeFocused()
      await expect(page.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute('aria-expanded', 'false')
    }
    for (const [name, hash] of PAGES) {
      await page.goto(`/#${hash}`)
      await expect(page.getByRole('main').first()).toBeVisible()
      await expect(mainNav(page)).toHaveCount(1)
      const width = (await mainNav(page).boundingBox())!.width
      expect(width, `${state} nav width on ${name}`).toBe(state === 'expanded' ? 248 : 88)
      await noSideScroll(page)
      await shot(page, `sidebar/${state}-${name}.png`, { settle: 800 })
    }
  }

  // The Friends drawer opens beside the rail, not under it
  await page.goto('/#/')
  await mainNav(page)
    .getByRole('button', { name: /friends/i })
    .first()
    .click()
  const drawer = page.getByRole('dialog', { name: 'Friends' })
  await expect(drawer).toBeVisible()
  await expect.poll(async () => (await drawer.boundingBox())!.x, { message: 'drawer beside the rail' }).toBe(88)
  await shot(page, 'sidebar/collapsed-friends.png', { settle: 800 })
  await ctx.close()
})

for (const [size, view] of [
  ['tablet-1024', VIEW.tablet1024],
  ['tablet-portrait', VIEW.tabletPortrait],
] as const) {
  test(`${size} keeps the rail and has no toggle`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    // A collapsed choice made on a desktop changes nothing here
    for (const stored of ['1', '0']) {
      await page.addInitScript(v => localStorage.setItem('dartcade.sidebarCollapsed', v), stored)
      await page.goto('/#/')
      await expect(page.getByRole('main').first()).toBeVisible()
      expect((await mainNav(page).boundingBox())!.width).toBe(88)
      await expect(page.getByRole('button', { name: /(Collapse|Expand) sidebar/ })).toBeHidden()
      await noSideScroll(page)
    }
    await shot(page, `sidebar/${size}-home.png`, { settle: 800 })
    await ctx.close()
  })
}
