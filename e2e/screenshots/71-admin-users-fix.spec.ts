import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The admin users list under its stats header, scrolled to the table, and the list when it can't load;
// docs/admin-users-fix/<scene>-<size>.png, answers mocked.
const USERS = Array.from({ length: 12 }, (_, i) => ({
  id: `u${i}`,
  name: ['Lena', 'Marco', 'Priya', 'Sofia', 'Rex', 'Jonas', 'Ava', 'Noah', 'Mia', 'Elias', 'Zoe', 'Luca'][i],
  email: `player${i}@example.test`,
  emailVerified: i % 4 !== 3,
  role: i === 0 ? 'admin' : i === 1 ? 'moderator' : null,
  createdAt: new Date(Date.UTC(2026, 11, 21, 18) - i * 2 * 86_400_000).toISOString(),
  lastLoginAt: i % 5 === 4 ? null : new Date(Date.UTC(2026, 11, 21, 19) - i * 3_600_000).toISOString(),
  avatar: { kind: 'preset', foreground: 'amber', background: 'carbon' },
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
  country: ['AT', 'IT', 'GB', 'ES', 'US', 'DE'][i % 6],
  average: i % 3 ? 40 + i * 3.1 : null,
  bridges: { connected: i % 4 === 0 ? 1 : 0, total: i % 4 === 0 ? 1 : 0 },
  ban: i === 4 ? { category: 'cheating', until: null, note: 'manual darts in ranked' } : null,
  supporter: false,
}))

for (const [size, view] of [
  ['desktop', { ...VIEW.desktop, width: 1440, height: 900 }],
  ['phone', VIEW.phone],
] as const) {
  test(`the users table under the stats on a ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await page.route(/\/api\/admin\/users(\?|$)/, r => r.fulfill({ json: { users: USERS } }))
    await page.goto('/#/admin/users')
    const first = page.getByRole('link', { name: 'Lena', exact: true })
    await first.scrollIntoViewIfNeeded()
    await expect(first).toBeInViewport()
    await page.getByRole('searchbox').scrollIntoViewIfNeeded()
    await shot(page, `admin-users-fix/users-${size}.png`)
    await ctx.close()
  })

  test(`the users list when it can't load on a ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await page.route(/\/api\/admin\/users(\?|$)/, r => r.abort('connectionreset'))
    await page.goto('/#/admin/users')
    const retry = page.getByRole('button', { name: 'Retry' })
    await retry.scrollIntoViewIfNeeded()
    await expect(page.getByText("Couldn't load the accounts.")).toBeInViewport()
    await shot(page, `admin-users-fix/users-error-${size}.png`)
    await ctx.close()
  })
}
