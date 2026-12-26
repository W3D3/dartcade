import { test, expect, type Page, type Locator } from '@playwright/test'
import { VIEW, api, docPath, open, openHash, shot, type View } from './helpers.js'

// Each page's loading skeleton against the page once it loaded: the page's requests (and /ws/me's first
// messages, for the friends list) are held until the scene lets them go, and the skeleton and the loaded page
// are each shot. The boxes of a few elements are logged before and after, to size a skeleton against the real
// content; they aren't asserted, since how tall a list or card ends up depends on the seeded data.
// docs/skeletons/<scene>-<skeleton|loaded>-<size>.png.

type Hold = { release: () => Promise<void> }

/** Holds the requests matching `urls` (and, with `ws`, what the server sends on /ws/me) until `release()`. */
async function hold(page: Page, urls: (string | RegExp)[], ws = false): Promise<Hold> {
  let open!: () => void
  const gate = new Promise<void>(r => (open = r))
  for (const url of urls)
    await page.route(url, async route => {
      await gate
      await route.fallback().catch(() => undefined)
    })
  if (ws)
    await page.routeWebSocket(/\/ws\/me/, socket => {
      const server = socket.connectToServer()
      server.onMessage(m => void gate.then(() => socket.send(m)))
    })
  return {
    release: async () => {
      open()
      for (const url of urls) await page.unroute(url)
    },
  }
}

const box = async (el: Locator) => {
  const b = await el.boundingBox({ timeout: 2000 }).catch(() => null)
  return b && { top: Math.round(b.y), height: Math.round(b.height) }
}

type Scene = {
  name: string
  hash: string
  urls: (string | RegExp)[]
  ws?: boolean
  /** Elements whose boxes are logged on the skeleton and on the loaded page. */
  probes: (page: Page) => { label: string; el: Locator }[]
}

async function scene(page: Page, view: string, s: Scene): Promise<void> {
  const held = await hold(page, s.urls, s.ws)
  await openHash(page, s.hash)
  await expect(page.locator('[aria-busy="true"] [role="status"]:not(.invisible)').first()).toBeVisible({ timeout: 30_000 })
  await page.waitForTimeout(700) // past the 150 ms delay
  const probes = s.probes(page)
  const before = await Promise.all(probes.map(p => box(p.el)))
  await page.screenshot({ path: docPath(`skeletons/${s.name}-skeleton-${view}.png`), animations: 'disabled', caret: 'hide' })
  await held.release()
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 10_000 })
  await shot(page, `skeletons/${s.name}-loaded-${view}.png`)
  for (const [i, p] of probes.entries())
    console.log(`${s.name} ${view} ${p.label}: skeleton ${JSON.stringify(before[i])} loaded ${JSON.stringify(await box(p.el))}`)
}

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
