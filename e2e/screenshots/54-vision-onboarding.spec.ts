import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, shot, type View } from './helpers.js'

// Dartcade Vision first (Settings-Boards-Empty, Mobile-Boards-Empty, Onboarding-NoBoard, Bridge-Install boards,
// behind boards.vision.enabled). The account is answered as having no board, and the install token is fixed so
// the command reads the same in every run.
async function noBoards(page: Page) {
  await page.route('**/api/boards', route => route.fulfill({ json: { boards: [] } }))
  await page.route('**/api/bridge-install-tokens', route => route.fulfill({ json: { token: 'dct_install_7KQ4M2XD' } }))
}

const empty: { name: string; view: View }[] = [
  { name: 'desktop', view: VIEW.wide },
  { name: 'phone', view: VIEW.phone },
]

for (const s of empty) {
  test(`no board yet: Install Dartcade Vision first (${s.name})`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', s.view)
    await noBoards(page)
    await page.goto('/#/settings/boards')
    await expect(page.getByRole('link', { name: 'Install Dartcade Vision' }).first()).toBeVisible()
    await shot(page, `board-settings/vision-empty-${s.name}.png`)
    await ctx.close()
  })
}

test('install the bridge: Dartcade Vision on Linux', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  await noBoards(page)
  await page.goto('/#/settings/boards?install')
  await expect(page.locator('pre')).toContainText('--cameras')
  await shot(page, 'board-settings/install-vision-desktop.png')
  await ctx.close()
})

test('install the bridge: Autodarts, picked by the link', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.phone)
  await noBoards(page)
  await page.goto('/#/settings/boards?install=autodarts')
  await expect(page.getByRole('radio', { name: /Autodarts/ })).toHaveAttribute('aria-checked', 'true')
  await shot(page, 'board-settings/install-autodarts-phone.png')
  await ctx.close()
})

// Dartcade Vision on Windows: the install runs the bridge in the login session (-Cameras). VISION_SHOTS=before
// takes the same view on the code before it, where Windows was refused.
const before = process.env.VISION_SHOTS === 'before'
for (const s of empty) {
  test(`install the bridge: Dartcade Vision on Windows (${s.name})`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', s.view)
    await noBoards(page)
    await page.goto('/#/settings/boards?install')
    await page.getByRole('tab', { name: 'Windows' }).click()
    if (before) await expect(page.getByText('Dartcade Vision runs on Linux for now')).toBeVisible()
    else await expect(page.locator('pre')).toContainText('-Cameras')
    await shot(page, `vision-windows/${before ? 'before' : 'after'}-install-${s.name}.png`, { fullPage: true })
    await ctx.close()
  })
}
