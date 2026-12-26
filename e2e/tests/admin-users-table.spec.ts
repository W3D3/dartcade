import { test, expect } from '../fixtures/auth.js'

// The users table sits under the stats header, which is taller than the screen: the page must scroll
// down to every row. In 0.23.0 the table's card shrank to nothing in the page's flex column, so the
// rows were there but clipped away and the list looked empty.

test.setTimeout(90_000)

const USERS = Array.from({ length: 30 }, (_, i) => ({
  id: `u${i}`,
  name: `player${i}`,
  email: `player${i}@example.test`,
  emailVerified: true,
  role: null,
  createdAt: new Date(Date.UTC(2026, 11, 21) - i * 86_400_000).toISOString(),
  lastLoginAt: null,
  avatar: { kind: 'preset', foreground: 'classic', background: 'classic' },
  equipped: {
    title: 'title.rookie',
    banner: 'banner.plain',
    colors: 'colors.dartcade',
    frame: 'frame.none',
    name: 'name.plain',
    sound: 'sound.none',
    celebration: 'celebration.standard',
    badge: 'badge.none',
  },
  country: null,
  average: null,
  bridges: { connected: 0, total: 0 },
  ban: null,
  supporter: false,
}))

for (const [name, viewport] of [
  ['laptop 1280x650', { width: 1280, height: 650 }],
  ['laptop 1280x720', { width: 1280, height: 720 }],
  ['laptop 1366x768', { width: 1366, height: 768 }],
  ['laptop 1440x900', { width: 1440, height: 900 }],
  ['laptop 1536x864', { width: 1536, height: 864 }],
  ['tablet', { width: 820, height: 1180 }],
  ['phone', { width: 390, height: 844 }],
] as const) {
  test(`the admin users list scrolls to its last row on a ${name}`, async ({ adminPage: page }) => {
    await page.setViewportSize(viewport)
    await page.route(/\/api\/admin\/users(\?|$)/, r => r.fulfill({ json: { users: USERS } }))
    await page.goto('/#/admin/users')
    await expect(page.getByRole('link', { name: 'player0', exact: true })).toBeAttached({ timeout: 60_000 })
    const card = page
      .locator('.card')
      .filter({ has: page.getByRole('link', { name: 'player0', exact: true }) })
      .last()
    const { clientHeight, scrollHeight } = await card.evaluate(el => ({ clientHeight: el.clientHeight, scrollHeight: el.scrollHeight }))
    expect(clientHeight, 'the table card takes the height of its rows').toBe(scrollHeight)
    for (const who of ['player0', 'player29']) {
      const link = page.getByRole('link', { name: who, exact: true })
      await link.scrollIntoViewIfNeeded({ timeout: 60_000 })
      await expect(link, `${who} can be scrolled into view`).toBeInViewport()
    }
  })
}
