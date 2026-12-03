import { test, expect, type Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// A hero's loadout popup on the battle stage (docs/dungeon-loadout/<size>.png). Client only: the animation lab
// draws the game's own BattleStage, so the only answers needed are the signed-in admin's, mocked here.
const ME = {
  signInMethods: ['password'],
  pictures: [],
  id: 'u-admin',
  name: 'Admin',
  email: 'admin@dartcade.local',
  nameNeedsChange: false,
  suggestedName: null,
  invisible: false,
  showLastOnline: 'friends',
  friendsVisibility: 'friends',
  discoverable: true,
  isAdmin: true,
  isModerator: false,
  impersonating: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  avatar: { kind: 'none' },
  country: null,
}

async function mockAdmin(page: Page) {
  await page.routeWebSocket(/\/(ws|bridge)\//, () => undefined)
  await page.route(
    u => u.pathname.startsWith('/api/') || u.pathname.startsWith('/ofrep'),
    r => {
      const url = new URL(r.request().url())
      if (url.pathname === '/api/me') return r.fulfill({ json: ME })
      if (url.pathname.startsWith('/ofrep')) return r.fulfill({ json: { flags: [] } })
      return r.fulfill({ json: url.pathname === '/api/boards' || url.pathname === '/api/gamemodes' ? [] : {} })
    },
  )
}

for (const [name, view] of [
  ['desktop', { ...VIEW.wide, height: 1500 }],
  ['phone', VIEW.phone],
] as const) {
  test(`a hero's loadout, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, null, view)
    await mockAdmin(page)
    await page.goto('/#/admin/dungeon')
    await page.getByRole('link', { name: 'Animations' }).click()
    await expect(page.getByTestId('animation-lab')).toBeVisible()
    await page
      .getByRole('button', { name: /^Max, HP .*show loadout/ })
      .first()
      .click()
    const popup = page.getByTestId('hero-loadout')
    await expect(popup).toBeVisible()
    await expect(popup.getByTestId('loadout-artifact')).toHaveCount(1)
    await shot(page, `dungeon-loadout/${name}.png`)
    await page.keyboard.press('Escape')
    await expect(popup).toBeHidden()
    await ctx.close()
  })
}
