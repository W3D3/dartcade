import { expect, type Page, type Locator } from '@playwright/test'
import { docPath, openHash, shot } from './helpers.js'

// A page's loading skeleton against the page once it loaded, for the skeleton scenes: the page's requests (and
// /ws/me's first messages, for the friends list) are held until the scene lets them go, and the skeleton and the
// loaded page are each shot. The boxes of a few elements are logged before and after, to size a skeleton against
// the real content; they aren't asserted, since how tall a list or card ends up depends on the seeded data.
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

export type Scene = {
  name: string
  hash: string
  urls: (string | RegExp)[]
  ws?: boolean
  /** Elements whose boxes are logged on the skeleton and on the loaded page. */
  probes: (page: Page) => { label: string; el: Locator }[]
}

export async function scene(page: Page, view: string, s: Scene): Promise<void> {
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
