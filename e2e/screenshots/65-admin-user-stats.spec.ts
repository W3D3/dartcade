import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The admin users page's header; docs/admin-stats/<scene>-<size>.png. The stack has a handful of
// accounts, so the numbers are made up here: a slow start, then a launch bump and a steadier climb.
// ADMIN_STATS_SHOTS=before takes users-before-<size>.png on the code without the header.
const before = process.env.ADMIN_STATS_SHOTS === 'before'
// Signups per day since the first account, 420 days ago; each range is the end of it
const ALL = Array.from({ length: 420 }, (_, t) => {
  const launch = t > 300 && t < 320 ? 25 : 0
  return Math.max(0, Math.round(1 + t / 50 + launch + 3 * Math.sin(t / 3.1) + (t % 7 >= 5 ? 4 : 0)))
})
const sum = (from: number, to = 0) => ALL.slice(ALL.length - from, ALL.length - to).reduce((a, b) => a + b, 0)
const stats = (url: string) => {
  const asked = Number(new URL(url).searchParams.get('days') ?? 90)
  const perDay = ALL.slice(-(asked || ALL.length))
  const days = perDay.length
  const total = ALL.reduce((a, b) => a + b, 0)
  return {
    generatedAt: '2026-12-21T20:42:10.000Z',
    days,
    total,
    verified: Math.round(total * 0.85),
    signups: {
      last24h: sum(1),
      previous24h: sum(2, 1),
      last7d: sum(7),
      previous7d: sum(14, 7),
      last30d: sum(30),
      previous30d: sum(60, 30),
    },
    active: { last24h: 96, last7d: 341, last30d: 612 },
    growth: { before: total - perDay.reduce((a, b) => a + b, 0), perDay },
  }
}

for (const [name, view] of [
  ['desktop', { ...VIEW.wide, height: 1500 }],
  ['phone', { ...VIEW.phone, height: 2000 }],
] as const) {
  test(`the users page's numbers, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await page.route('**/api/admin/users/stats?*', r => r.fulfill({ json: stats(r.request().url()) }))
    await page.goto('/#/admin/users')
    if (before) {
      await expect(page.getByText('admin@dartcade.local')).toBeVisible()
      await shot(page, `admin-stats/users-before-${name}.png`)
      return ctx.close()
    }
    await expect(page.getByText('Accounts over time')).toBeVisible()
    await shot(page, `admin-stats/users-${name}.png`)
    await page.getByRole('group', { name: 'Range' }).getByRole('button', { name: 'All time' }).click()
    await expect(page.getByText('New users per month')).toBeVisible()
    await shot(page, `admin-stats/users-all-${name}.png`)
    // the hover dot on the growth line, in the line's colour
    const box = (await page.getByRole('img', { name: 'Accounts at the end of each day' }).boundingBox())!
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5)
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5, { steps: 5 })
    await expect(page.locator('.chart-tooltip')).toBeVisible()
    await shot(page, `admin-stats/users-hover-${name}.png`, { keepPointer: true })
    await ctx.close()
  })
}
