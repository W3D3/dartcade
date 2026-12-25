import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The admin users list below lg; docs/admin-users-mobile/<scene>-<size>.png, answers mocked.
// ADMIN_USERS_SHOTS=before names them users-before-<size>.png, for the table the page had.
const before = process.env.ADMIN_USERS_SHOTS === 'before'
const look = (frame: string, name = 'name.plain') => ({
  title: 'title.rookie',
  banner: 'banner.plain',
  colors: 'colors.dartcade',
  frame,
  name,
  sound: 'sound.none',
  celebration: 'celebration.standard',
})
const person = (i: number, name: string, extra: Record<string, unknown>) => ({
  id: `u${i}`,
  name,
  email: `${name.toLowerCase()}@example.test`,
  emailVerified: true,
  role: null,
  createdAt: new Date(Date.UTC(2026, 11, 21, 18) - i * 5 * 86_400_000).toISOString(),
  lastLoginAt: new Date(Date.UTC(2026, 11, 21, 19) - i * 3_600_000).toISOString(),
  avatar: { kind: 'preset', foreground: 'amber', background: 'carbon' },
  equipped: look('frame.none'),
  country: 'AT',
  average: 61.2,
  bridges: { connected: 0, total: 0 },
  ban: null,
  ...extra,
})
const USERS = [
  person(0, 'Lena', { role: 'admin', average: 78.4, equipped: look('frame.legend', 'name.gold') }),
  person(1, 'Marco', { role: 'moderator', country: 'IT' }),
  person(2, 'Priya', { country: 'GB', average: 91.7 }),
  person(3, 'Sofia', { country: 'ES', emailVerified: false, average: null }),
  person(4, 'Rex', {
    country: 'US',
    ban: { category: 'cheating', until: null, note: 'manual darts in ranked' },
    bridges: { connected: 1, total: 2 },
  }),
]

for (const [name, view] of [
  ['phone', { ...VIEW.phone, height: 2600 }],
  ['small-phone', { ...VIEW.smallPhone, height: 2600 }],
  ['tablet', { ...VIEW.tabletPortrait, height: 2200 }],
] as const) {
  test(`the users list on a ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await page.route(/\/api\/admin\/users(\?|$)/, r => r.fulfill({ json: { users: USERS } }))
    await page.goto('/#/admin/users')
    await expect(page.getByText('manual darts in ranked')).toBeVisible()
    const noPageScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    expect(noPageScroll).toBe(true)
    await shot(page, `admin-users-mobile/${before ? 'users-before' : 'users'}-${name}.png`)
    if (before) return ctx.close()
    let activityRequests = 0
    await page.route(/\/api\/admin\/users\/u0\/activity/, r => (activityRequests++, r.continue()))
    await page.getByRole('button', { name: 'Activity of Lena' }).click()
    await expect(page.getByRole('group', { name: 'Actions for Lena' })).toBeVisible()
    await shot(page, `admin-users-mobile/users-open-${name}.png`)
    expect(activityRequests, 'one activity request per opened row').toBe(1)
    await ctx.close()
  })
}
