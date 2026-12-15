import { test, expect } from '@playwright/test'
import { open, shot } from './helpers.js'

// One page header on every page (PageHeader): the title, a line under it and the page's actions;
// docs/page-header/<size>-<page>.png. PAGE_HEADER_SHOTS=before takes the same pages on the old code
// (prefix `before-`).

const prefix = process.env.PAGE_HEADER_SHOTS === 'before' ? 'before-' : ''
const SIZES = {
  desktop: { width: 1440, height: 900, scale: 1 },
  phone: { width: 390, height: 844, scale: 2 },
} as const
const PAGES: [name: string, hash: string][] = [
  ['create', '/create'],
  ['coach', '/coach'],
  ['tournaments', '/tournaments'],
  ['friends', '/friends'],
  ['progress', '/progress'],
  ['history', '/stats/history'],
]

for (const [size, view] of Object.entries(SIZES)) {
  test(`page headers, ${size}`, async ({ browser }) => {
    test.setTimeout(120_000)
    const { ctx, page } = await open(browser, 'admin', view)
    for (const [name, hash] of PAGES) {
      await page.goto(`/#${hash}`)
      await expect(page.getByRole('main').first()).toBeVisible()
      await shot(page, `page-header/${prefix}${size}-${name}.png`, { settle: 800 })
    }
    await ctx.close()
  })
}
