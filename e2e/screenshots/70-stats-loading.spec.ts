import fs from 'fs'
import { test, expect, type Page } from '@playwright/test'
import { VIEW, closeToasts, docPath, open, type View } from './helpers.js'
import { mockStatsModes } from './statsModes.js'

// The Stats page while its numbers load: the first load (skeleton), loaded, another period loading
// (the old numbers dimmed), then a switch to X01's tab, whose first numbers load under the same
// header and tabs. Each answer is held until the scene lets it go. docs/stats-loading/<phase>-<size>.png;
// STATS_LOADING_SHOTS=before takes the same scenes of the old code as before-<phase>-<size>.png.

const json = (file: string) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), 'utf8')) as Record<string, unknown>
const CRICKET = json('./stats-cricket.json')
const X01 = json('./stats-x01.json')
const prefix = process.env.STATS_LOADING_SHOTS === 'before' ? 'before-' : ''

type Gates = Map<string, () => void>
async function held(page: Page, gates: Gates) {
  await mockStatsModes(page, { cricket: 9, x01: 52 })
  for (const [mode, answer] of [
    ['cricket', CRICKET],
    ['x01', X01],
  ] as const)
    await page.route(`**/api/stats/${mode}*`, async route => {
      const range = new URL(route.request().url()).searchParams.get('range') ?? ''
      await new Promise<void>(r => gates.set(`${mode}:${range}`, r))
      await route.fulfill({ json: { ...answer, range } })
    })
}
const release = async (gates: Gates, key: string) => {
  await expect.poll(() => gates.has(key)).toBe(true)
  gates.get(key)?.()
}
const snap = (page: Page, phase: string, size: string) =>
  page.screenshot({ path: docPath(`stats-loading/${prefix}${phase}-${size}.png`), animations: 'disabled', caret: 'hide' })

for (const [size, view] of [
  ['desktop', VIEW.wide],
  ['phone', VIEW.phone],
] as [string, View][]) {
  test(`stats loading phases (${size})`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    const gates: Gates = new Map()
    await held(page, gates)
    await page.goto('/#/stats/cricket')
    await expect(page.locator('[aria-busy="true"]').first()).toBeVisible({ timeout: 20_000 })
    await closeToasts(page)
    await page.waitForTimeout(700) // past the skeleton's 150 ms delay
    await snap(page, 'skeleton', size)

    await release(gates, 'cricket:days30')
    await expect(page.getByRole('heading', { name: 'Did you know?' })).toBeVisible()
    await page.waitForTimeout(500)
    await snap(page, 'loaded', size)

    await page.getByRole('group', { name: 'Period' }).getByRole('link', { name: 'All time' }).click()
    await page.waitForTimeout(500)
    await snap(page, 'switching', size)
    await release(gates, 'cricket:all')
    await page.waitForTimeout(300)

    await page.getByRole('navigation', { name: 'Game mode' }).getByRole('link', { name: 'X01' }).click()
    await page.waitForTimeout(700)
    await snap(page, 'mode-switch', size)
    await release(gates, 'x01:all')
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
    await page.waitForTimeout(500)
    await snap(page, 'x01', size)
    await ctx.close()
  })
}
