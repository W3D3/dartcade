import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { VIEW, open, openHash, shot } from './helpers.js'

// The Support Dartcade link on hover: pinkish red and a filled heart; docs/support-heart/<scene>.png.
// GET /api/auth-info is answered here, so the stack needs no SUPPORT_*_URL.
async function withSupport(page: Page): Promise<void> {
  await page.route('**/api/auth-info', async route => {
    const res = await route.fetch().catch(() => null)
    const body = res && (await res.json().catch(() => null))
    const support = { providers: [{ id: 'kofi', label: 'Ko-fi', description: 'One-off tip', url: 'https://ko-fi.com/dartcade' }] }
    if (body) await route.fulfill({ response: res, json: { ...body, support } })
    else await route.abort()
  })
}

async function hoverShots(page: Page, link: ReturnType<Page['getByRole']>, name: string): Promise<void> {
  await expect(link).toBeVisible()
  await shot(page, `support-heart/${name}-idle.png`)
  await link.hover()
  await shot(page, `support-heart/${name}-hover.png`, { keepPointer: true })
}

for (const [name, view] of [
  ['expanded', { width: 1440, height: 900, scale: 1 }],
  ['rail', { width: 1180, height: 820, scale: 1 }],
] as const) {
  test(`support link, ${name} sidebar`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'phil', view)
    await withSupport(page)
    await openHash(page, '/')
    await hoverShots(page, page.getByRole('link', { name: 'Support Dartcade' }), name)
    await ctx.close()
  })
}

test('support link, phone account menu', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'phil', VIEW.phone)
  await withSupport(page)
  await openHash(page, '/')
  await page.getByRole('button', { name: 'Account' }).first().click()
  await expect(page.getByRole('menuitem', { name: 'Support Dartcade' })).toBeVisible()
  await shot(page, 'support-heart/phone-menu.png')
  await ctx.close()
})
