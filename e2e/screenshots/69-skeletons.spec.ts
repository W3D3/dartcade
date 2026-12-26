import { test, type Page } from '@playwright/test'
import { VIEW, api, open, type View } from './helpers.js'
import { scene, type Scene } from './skeletons.js'

// The skeletons of the main pages (skeletons.ts), desktop and phone.

const homeCard = (page: Page, name: string) => ({ label: name, el: page.getByRole('region', { name, exact: true }) })

const SCENES: Scene[] = [
  {
    name: 'home',
    hash: '/',
    urls: ['**/api/home/**', '**/api/games?*', '**/api/games/stats?*', '**/api/ranked/me'],
    probes: page => [homeCard(page, 'Your form'), homeCard(page, 'Ranked'), homeCard(page, 'Jump back in')],
  },
  {
    name: 'friends',
    hash: '/friends',
    urls: [],
    ws: true,
    probes: page => [{ label: 'Your status', el: page.getByRole('heading', { name: 'Your status' }) }],
  },
  {
    name: 'boards',
    hash: '/settings/boards',
    urls: ['**/api/boards'],
    probes: page => [{ label: 'page bottom', el: page.locator('main').last() }],
  },
  {
    name: 'missions',
    hash: '/play/missions',
    urls: ['**/api/missions?*', '**/api/missions/sets'],
    probes: page => [{ label: 'Missions tabs', el: page.getByRole('navigation', { name: 'Missions' }) }],
  },
  {
    name: 'ranked',
    hash: '/play/ranked',
    urls: ['**/api/ranked/me'],
    probes: page => [{ label: 'page', el: page.locator('main').last() }],
  },
]

for (const [view, size] of [
  ['desktop', VIEW.wide],
  ['phone', VIEW.phone],
] as [string, View][]) {
  test(`skeletons (${view})`, async ({ browser }) => {
    test.setTimeout(300_000)
    const { page, ctx } = await open(browser, 'admin', size)
    for (const s of SCENES) await scene(page, view, s)
    const { games } = (await api(page).get('/api/games?limit=1')) as { games: { id: string }[] }
    await scene(page, view, {
      name: 'details',
      hash: `/stats/history/${games[0].id}`,
      urls: [`**/api/games/${games[0].id}`],
      probes: p => [{ label: 'header', el: p.locator('main header, header').last() }],
    })
    await ctx.close()
  })
}
