import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { docPath, open } from './helpers.js'

// The Forest stage on the Dungeon battle (docs/dungeon-forest/<size>.png; BEFORE=1 writes <size>-before.png).
// Shot in the animation lab (client only, the signed-in admin's answers mocked, so any served frontend works).
// The ultrawide stage is the lab's stage moved into a 3840 px wide wrapper: the battle screen of a 3840x1080
// monitor has the same stage, and the picture must cover it with no gap.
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
      // everything else the shell asks for on start (boards, game modes, preferences): empty
      return r.fulfill({ json: url.pathname === '/api/boards' || url.pathname === '/api/gamemodes' ? [] : {} })
    },
  )
}

const SIZES = [
  ['desktop', { width: 1440, height: 900, scale: 1 }, undefined],
  ['ultrawide', { width: 3840, height: 1080, scale: 1 }, 3840],
  ['phone', { width: 390, height: 844, scale: 2 }, undefined],
] as const

const suffix = process.env.BEFORE ? '-before' : ''

for (const [name, view, stageWidth] of SIZES) {
  test(`the Forest stage, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, null, view)
    await mockAdmin(page)
    await page.goto('/#/admin/dungeon')
    await page.getByRole('link', { name: 'Animations' }).click()
    const stage = page.getByTestId('battle-stage')
    await expect(stage).toBeVisible()
    // out of the lab's scroll box into a full-width wrapper with the Dungeon's colours
    if (stageWidth)
      await stage.evaluate((el, w) => {
        const wrap = document.createElement('div')
        wrap.className = 'dg-theme'
        wrap.style.cssText = `position:fixed;left:0;top:0;z-index:9999;width:${w}px`
        wrap.append(el)
        document.body.append(wrap)
      }, stageWidth)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(600)
    await stage.screenshot({ path: docPath(`dungeon-forest/${name}${suffix}.png`), animations: 'disabled' })

    if (!process.env.BEFORE) {
      // each layer covers the stage from its left edge to its right (inside its 2 px border), whatever the width
      const box = await stage.boundingBox()
      for (const layer of await page.locator('[data-layer]').all()) {
        const l = await layer.boundingBox()
        expect(l!.x).toBeLessThanOrEqual(box!.x + 3)
        expect(l!.x + l!.width).toBeGreaterThanOrEqual(box!.x + box!.width - 3)
      }
      await expect(page.locator('[data-layer="close"]')).toHaveCSS('animation-name', /drift$/)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await expect(page.locator('[data-layer="close"]')).toHaveCSS('animation-name', 'none')
    }
    await ctx.close()
  })
}
