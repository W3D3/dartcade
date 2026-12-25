import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The Games played subpage of the admin Activity page; docs/admin-activity/games-<size>.png. The answers are made up.
const DAYS = 30
const day = (i: number) => new Date(Date.UTC(2026, 9, 17 + i)).toISOString().slice(0, 10)
const perDay = Array.from({ length: DAYS }, (_, i) => ({
  day: day(i),
  count: Math.round(140 * (1 + 0.35 * Math.sin(i / 2.2) + (i % 7 >= 5 ? 0.35 : 0))),
}))
type Seat = [string, string | null]
const seats = (names: Seat[]) => names.map(([name, country], i) => ({ name, userId: `u${i}`, bot: false, country, placement: i + 1 }))
const rows: [string, string, boolean, Seat[]][] = [
  [
    'x01',
    'finished',
    true,
    [
      ['Anna', 'AT'],
      ['Dirk', 'DE'],
    ],
  ],
  [
    'cricket',
    'finished',
    false,
    [
      ['Lena', 'AT'],
      ['Mo', 'DE'],
      ['Nora', null],
    ],
  ],
  [
    'x01',
    'finished',
    false,
    [
      ['Anna', 'AT'],
      ['Arno', 'AT'],
    ],
  ],
  [
    'minigolf',
    'finished',
    false,
    [
      ['Lena', 'AT'],
      ['Dirk', 'DE'],
      ['Mo', 'DE'],
      ['Nora', null],
    ],
  ],
  ['atc', 'aborted', false, [['Dirk', 'DE']]],
  [
    'x01',
    'finished',
    true,
    [
      ['Mo', 'DE'],
      ['Lena', 'AT'],
    ],
  ],
]
const gamesOf = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const [mode, status, ranked, p] = rows[i % rows.length]
    return {
      id: `g${i}`,
      mode,
      status,
      createdAt: new Date(Date.UTC(2026, 10, 15, 19, 12) - i * 3_600_000).toISOString(),
      finishedAt: status === 'finished' ? new Date(Date.UTC(2026, 10, 15, 19, 40) - i * 3_600_000).toISOString() : null,
      ranked,
      invalidated: false,
      players: seats(p),
    }
  })
const games = gamesOf(rows.length)
const body = {
  total: 4210,
  page: 1,
  pageSize: 25,
  perDay,
  games,
  users: [
    { id: 'u1', name: 'Anna' },
    { id: 'u2', name: 'Dirk' },
  ],
}

for (const [name, view] of [
  ['desktop', { ...VIEW.wide, height: 1800 }],
  ['phone', { ...VIEW.phone, height: 3000 }],
] as const) {
  test(`the games played page, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await page.route('**/api/admin/activity/games?**', r => r.fulfill({ json: body }))
    await page.goto('/#/admin/activity/games?users=i:u1,o:u2&countries=i:AT&match=all&players=3-4&kind=ranked&modes=x01,cricket')
    await expect(page.getByText('4 210 games')).toBeVisible()
    await shot(page, `admin-activity/games-${name}.png`)
    await ctx.close()
  })
}

// At a real viewport the page scrolls inside PageMain's flex column, which once squeezed the list card to a sliver
for (const [name, view] of [
  ['desktop', VIEW.wide],
  ['phone', VIEW.phone],
] as const) {
  for (const [count, total] of [
    [25, 97],
    [2, 2],
    [0, 0],
  ] as const) {
    test(`the games played list with ${count} games, ${name}`, async ({ browser }) => {
      const { ctx, page } = await open(browser, 'admin', view)
      await page.route('**/api/admin/activity/games?**', r =>
        r.fulfill({ json: { ...body, total, perDay: total ? perDay : [], games: gamesOf(count), users: [] } }),
      )
      await page.goto('/#/admin/activity/games')
      await expect(page.getByText(`${total} ${total === 1 ? 'game' : 'games'}`, { exact: true })).toBeVisible()
      const list = page.getByRole('region', { name: 'Matching games' })
      if (count === 0) {
        await expect(list.getByText('No games match these filters.')).toBeVisible()
      } else {
        await expect(list.getByRole('listitem')).toHaveCount(count)
        await list.getByRole('listitem').last().scrollIntoViewIfNeeded()
        await expect(list.getByRole('listitem').last()).toBeInViewport()
        await expect(list.getByText(`Page 1 of ${Math.ceil(total / 25)}`)).toBeInViewport()
      }
      const box = (await list.boundingBox())!
      const rows = await list.getByRole('listitem').evaluateAll(els => els.reduce((h, el) => h + el.getBoundingClientRect().height, 0))
      expect(box.height, 'the list card is as tall as its rows').toBeGreaterThan(rows + 40)
      await list.scrollIntoViewIfNeeded()
      await shot(page, `admin-activity/games-list-${count}-${name}.png`)
      await ctx.close()
    })
  }
}

// The list and the Dates switch must fit a phone without the page scrolling sideways;
// docs/admin-users-mobile/games-*.png (ADMIN_USERS_SHOTS=before names them games-before-*.png)
for (const [name, view] of [
  ['phone', { ...VIEW.phone, height: 2400 }],
  ['small-phone', { ...VIEW.smallPhone, height: 2400 }],
] as const) {
  test(`the games played list and Dates switch fit, ${name}`, async ({ browser }) => {
    const before = process.env.ADMIN_USERS_SHOTS === 'before'
    const { ctx, page } = await open(browser, 'admin', view)
    await page.route('**/api/admin/activity/games?**', r => r.fulfill({ json: { ...body, games: gamesOf(25) } }))
    await page.goto('/#/admin/activity/games?range=custom&from=2026-11-01&to=2026-11-15')
    const list = page.getByRole('region', { name: 'Matching games' })
    await expect(list.getByRole('listitem')).toHaveCount(25)
    await shot(page, `admin-users-mobile/games-${before ? 'before-' : ''}${name}.png`)
    const dates = page.getByRole('radiogroup', { name: 'Date range' })
    const box = (await dates.boundingBox())!
    expect(box.x + box.width, 'the Dates switch ends inside the screen').toBeLessThanOrEqual(view.width)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await ctx.close()
  })
}
