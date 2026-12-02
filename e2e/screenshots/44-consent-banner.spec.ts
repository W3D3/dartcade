import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, openHash, shot } from './helpers.js'

// The consent banner for the RUM script (RUM_CONSENT_REQUIRED): on a first visit, over the privacy policy,
// and reopened from Settings' Cookie settings; docs/consent-banner/<size>-<scene>.png. The page gets the
// meta tag the server adds in that mode here, so the stack needs no RUM settings, and the script is never fetched.

const RUM = 'https://rum.invalid/rum.js'

/** Serves the page as a consent deployment would; returns how often the RUM script was requested so far. */
async function asConsentDeployment(page: Page): Promise<() => number> {
  let requests = 0
  await page.route(RUM, route => {
    requests++
    return route.abort()
  })
  await page.route(
    url => url.pathname === '/',
    async route => {
      const res = await route.fetch()
      const body = (await res.text()).replace('<head>', `<head><meta name="dartcade-rum" content="${RUM}" />`)
      await route.fulfill({ response: res, body })
    },
  )
  return () => requests
}

const rumCookies = async (page: Page) => (await page.context().cookies()).filter(c => /^(dt|rx)/.test(c.name))

test('consent banner', async ({ browser }) => {
  test.setTimeout(300_000)
  for (const [size, view] of [
    ['desktop', VIEW.desktop],
    ['phone', VIEW.phone],
  ] as const) {
    {
      const { ctx, page } = await open(browser, null, view)
      const rumRequests = await asConsentDeployment(page)
      await openHash(page, '/login')
      await expect(page.getByRole('heading', { name: 'Performance monitoring' })).toBeVisible()
      expect(rumRequests(), 'no RUM request before a choice').toBe(0)
      const pageBox = await page.locator('.h-dvh.overflow-y-auto > div').first().boundingBox()
      expect(pageBox?.height, 'the banner does not shrink the page behind it').toBeGreaterThanOrEqual(view.height)
      await shot(page, `consent-banner/${size}-first-visit.png`)
      await page.getByRole('link', { name: 'privacy policy' }).click()
      await expect(page.getByRole('link', { name: 'Imprint' })).toBeVisible()
      await shot(page, `consent-banner/${size}-privacy.png`)
      await page.getByRole('button', { name: 'Decline' }).click()
      await openHash(page, '/login')
      await expect(page.getByRole('heading', { name: 'Performance monitoring' })).toBeHidden()
      expect(rumRequests(), 'no RUM request after Decline').toBe(0)
      expect(await rumCookies(page)).toEqual([])
      await ctx.close()
    }
    {
      const { ctx, page } = await open(browser, 'phil', view)
      const rumRequests = await asConsentDeployment(page)
      await openHash(page, '/settings/profile')
      await expect(page.getByRole('heading', { name: 'Performance monitoring' })).toBeVisible()
      expect(rumRequests(), 'no RUM request before Accept').toBe(0)
      expect(await rumCookies(page)).toEqual([])
      await page.getByRole('button', { name: 'Accept' }).click()
      await expect.poll(rumRequests, { message: 'the script is requested after Accept' }).toBe(1)
      await expect(page.getByRole('heading', { name: 'Performance monitoring' })).toBeHidden()
      await page.getByRole('button', { name: 'Cookie settings' }).click()
      await expect(page.getByText('You currently allow it.')).toBeVisible()
      await expect(page.getByRole('region', { name: 'Performance monitoring' })).toBeFocused()
      await shot(page, `consent-banner/${size}-settings.png`)
      await ctx.close()
    }
  }
})
