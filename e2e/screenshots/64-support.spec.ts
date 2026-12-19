import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, openHash, shot } from './helpers.js'

// Support Dartcade (the SUPPORT_*_URL variables): the page with three providers and with one;
// docs/support/<size>-<scene>.png. GET /api/auth-info is answered here, so the stack needs no env.
const KOFI = { id: 'kofi', label: 'Ko-fi', description: 'One-off tip, card or PayPal', url: 'https://ko-fi.com/dartcade' }
const PAYPAL = { id: 'paypal', label: 'PayPal', description: 'One-off, with a PayPal account or a card', url: 'https://paypal.me/dartcade' }
const PATREON = { id: 'patreon', label: 'Patreon', description: 'Monthly, no perks', url: 'https://www.patreon.com/dartcade' }

async function authInfo(page: Page, providers: (typeof KOFI)[]): Promise<void> {
  await page.route('**/api/auth-info', async route => {
    // A request cut off by the page's own reload has no body to read
    const res = await route.fetch().catch(() => null)
    const body = res && (await res.json().catch(() => null))
    if (body) await route.fulfill({ response: res, json: { ...body, support: { providers } } })
    else await route.abort()
  })
}

for (const [name, view, scene, providers] of [
  ['desktop', { width: 1440, height: 900, scale: 1 }, 'three', [KOFI, PAYPAL, PATREON]],
  ['desktop', { width: 1440, height: 900, scale: 1 }, 'one', [KOFI]],
  ['phone', VIEW.phone, 'three', [KOFI, PAYPAL, PATREON]],
] as const) {
  test(`support page at ${name}, ${scene}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'phil', view)
    await authInfo(page, [...providers])
    await openHash(page, '/support')
    await expect(page.getByRole('link', { name: /Ko-fi/ })).toHaveAttribute('href', KOFI.url)
    await shot(page, `support/${name}-${scene}.png`)
    await ctx.close()
  })
}
