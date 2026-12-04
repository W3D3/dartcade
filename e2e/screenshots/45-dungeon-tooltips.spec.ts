import { test, expect, type Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The mechanics' tooltips on the battle stage, shown in the animation lab (#/admin/dungeon?tab=animations); docs/dungeon-tooltips/<scene>-<size>.png.
// Client only, so the only answers it needs are the signed-in admin's, mocked here: the scene works against any
// served frontend, with or without a backend.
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
  // the sockets (presence, lobby) have no server here: an open socket that says nothing
  await page.routeWebSocket(/\/(ws|bridge)\//, () => undefined)
  await page.route(
    u => u.pathname.startsWith('/api/') || u.pathname.startsWith('/ofrep'),
    r => {
      const url = new URL(r.request().url())
      if (url.pathname === '/api/me') return r.fulfill({ json: ME })
      if (url.pathname.startsWith('/ofrep')) return r.fulfill({ json: { flags: [] } })
      if (url.pathname === '/api/dungeon/art') return r.fulfill({ json: { items: [], max: 0 } })
      // everything else the shell asks for on start (boards, game modes, preferences): empty
      return r.fulfill({ json: url.pathname === '/api/boards' || url.pathname === '/api/gamemodes' ? [] : {} })
    },
  )
}

const SCENES = [
  ['desktop', { ...VIEW.wide, height: 1100 }],
  ['phone', VIEW.phone],
] as const

for (const [name, view] of SCENES) {
  test(`the mechanics' tooltips, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, null, view)
    await mockAdmin(page)
    await page.goto('/#/admin/dungeon')
    await page.getByRole('link', { name: 'Animations' }).click()
    const stage = page.getByTestId('battle-stage').first()
    await expect(stage).toBeVisible()
    const tip = page.getByTestId('dg-tip')
    // hover on a desktop, a tap on a phone: either opens it
    const show = async (trigger: ReturnType<Page['locator']>) => {
      await trigger.scrollIntoViewIfNeeded()
      if (name === 'phone') await trigger.tap()
      else await trigger.hover()
      await expect(tip).toBeVisible()
    }
    const close = async () => {
      // a tap outside closes it on a phone; Escape (or moving away) does elsewhere
      if (name === 'phone') await page.touchscreen.tap(view.width - 4, view.height / 2)
      else await page.keyboard.press('Escape')
      await expect(tip).toHaveCount(0)
    }

    // the enemy's telegraph: its name, damage and what it does
    await show(
      page
        .locator('button[aria-describedby]')
        .filter({ has: page.getByTestId('intent') })
        .first(),
    )
    await expect(tip).toContainText('hits every living hero')
    await shot(page, `dungeon-tooltips/intent-${name}.png`, { keepPointer: true })
    await close()

    if (name === 'desktop') {
      // the enemy's plate: its HP, then each weakness, resistance and immunity
      const plate = page.getByTestId('enemy').first().locator('button[aria-describedby]')
      for (const [i, word] of [
        [0, 'Hit points'],
        [1, 'deal x2 damage'],
      ] as const) {
        await show(plate.nth(i))
        await expect(tip).toContainText(word)
        await shot(page, `dungeon-tooltips/enemy-${i}-${name}.png`, { keepPointer: true })
        await close()
      }
    }

    // a hero's plate opens their loadout, with what Block and HP mean at their numbers
    await page.locator('button[aria-label$="show loadout"]').first().click()
    await expect(page.getByTestId('loadout-rules')).toContainText('Block')
    await shot(page, `dungeon-tooltips/hero-loadout-${name}.png`, { keepPointer: true })
    await ctx.close()
  })
}
