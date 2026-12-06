import { test, expect } from '@playwright/test'
import { VIEW, mockLabAdmin, open, shot } from './helpers.js'

// The Dungeons & Darts admin page's tabs (#/admin/dungeon/<tab>); docs/dungeon-admin-tabs/<tab>-<size>.png. Client only: the
// admin's answers and the content API are mocked here, so the scene works against any served frontend. The art library holds two
// made-up entries (no licensed art; their pixels are a plain square).
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const art = (slug: string, name: string, kind: 'png' | 'gif') => ({
  slug,
  name,
  kind,
  width: 32,
  height: 32,
  bytes: 2400,
  durationMs: kind === 'gif' ? 900 : null,
  etag: 'e1',
  createdAt: '2026-12-01T10:00:00.000Z',
  uses: slug === 'flame-sword' ? ['fireSword'] : [],
})

const TABS = [
  ['overview', 'Overview'],
  ['enemies', 'Enemies'],
  ['artifacts', 'Artifacts'],
  ['segments', 'Segment items'],
  ['art', 'Art library'],
  ['animations', 'Animations'],
  ['sounds', 'Sounds'],
  ['playground', 'Playground'],
  ['simulate', 'Simulate'],
] as const

for (const [name, view] of [
  ['desktop', { ...VIEW.wide, height: 1100 }],
  ['phone', VIEW.phone],
] as const) {
  test(`walks the tabs, ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, null, view)
    const problems: string[] = []
    page.on('pageerror', e => problems.push(e.message))
    await mockLabAdmin(page)
    const saved = (part: string) => ({
      part,
      saved:
        part === 'enemies'
          ? {
              enemies: {
                bogMoth: {
                  name: 'Bog moth',
                  rarity: 'common',
                  hp: 60,
                  sprite: 'slime',
                  pattern: [{ kind: 'attack', id: 'bogMothHit', name: 'Flutter', value: 6 }],
                  defences: { weak: [], resist: [], immune: [] },
                  note: '',
                  appears: [{ room: 'fight', from: 1, weight: 1 }],
                },
              },
            }
          : null,
      problems: [],
      savedBy: part === 'enemies' ? 'Admin' : null,
      savedAt: part === 'enemies' ? '2026-12-05T18:30:00.000Z' : null,
    })
    await page.route('**/api/admin/dungeon/content/*', r =>
      r.fulfill({ json: saved(new URL(r.request().url()).pathname.split('/').pop()!) }),
    )
    await page.route('**/api/dungeon/art', r =>
      r.fulfill({ json: { items: [art('flame-sword', 'Flame sword', 'gif'), art('old-key', 'Old key', 'png')], max: 40 } }),
    )
    await page.route('**/api/dungeon/art/*', r => r.fulfill({ body: PIXEL, contentType: 'image/png' }))

    await page.goto('/#/admin/dungeon')
    await expect(page.getByRole('tablist', { name: 'Dungeons & Darts tools' })).toBeVisible()
    for (const [id, title] of TABS) {
      await page.getByRole('tab', { name: title }).click()
      // the bare address is the Overview, so its own tab does not move it
      if (id !== 'overview') await expect(page).toHaveURL(new RegExp(`/admin/dungeon/${id}$`))
      await expect(page.getByRole('tab', { name: title })).toHaveAttribute('aria-selected', 'true')
      await page.waitForTimeout(300)
      await shot(page, `dungeon-admin-tabs/${id}-${name}.png`)
    }
    // a refresh and the back button keep the tab
    await page.goBack()
    await expect(page).toHaveURL(/\/admin\/dungeon\/playground$/)
    await page.reload()
    await expect(page.getByRole('tab', { name: 'Playground' })).toHaveAttribute('aria-selected', 'true')
    expect(problems).toEqual([])
    await ctx.close()
  })
}
