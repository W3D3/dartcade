import { test, type Page, type Route } from '@playwright/test'
import { VIEW, closeToasts, docPath, open, shot, type View } from './helpers.js'
import { greenhornCourse } from '../../backend/src/shared/minigolf/courses/greenhorn.js'
import { kingfisherCourse } from '../../backend/src/shared/minigolf/courses/kingfisher.js'

// Minigolf's course selector, Choose a course and the Browse page (Play-Minigolf, Minigolf-Courses
// artboards); docs/minigolf-courses/<scene>-<size>.png. The catalog is answered here, so every
// source (official, mine, friends', community) shows whatever the seed holds.

type Hole = (typeof greenhornCourse.holes)[number]
const pick = (holes: readonly Hole[], ...i: number[]) => i.map(n => holes[n % holes.length]!)
const sumPar = (holes: readonly Hole[]) => holes.reduce((n, h) => n + h.par, 0)

const course = (
  id: string,
  name: string,
  holes: readonly Hole[],
  extra: {
    source?: string
    authorName?: string | null
    difficulty?: 1 | 2 | 3
    plays?: number
    description?: string
    played?: boolean
    features?: string[]
  } = {},
) => ({
  card: {
    id,
    ownerUserId: extra.source && extra.source !== 'official' ? `u-${id}` : null,
    source: extra.source ?? 'official',
    name,
    description: extra.description ?? '',
    difficulty: extra.difficulty ?? 2,
    authorName: extra.authorName ?? null,
    holeCount: holes.length,
    par: sumPar(holes),
    plays: extra.plays ?? 0,
    publishedAt: '2026-12-10T18:00:00.000Z',
    lastPlayedAt: extra.played ? '2026-12-22T20:00:00.000Z' : null,
    features: extra.features ?? ['walls'],
    thumbnail: holes[0],
  },
  holes,
})

const G = greenhornCourse.holes
const K = kingfisherCourse.holes
const COURSES = [
  course('greenhorn', 'Greenhorn', G, {
    difficulty: 1,
    plays: 214,
    description: 'Nine friendly holes, each with one new trick to learn.',
    played: true,
    features: ['bumpers', 'slopes', 'walls'],
  }),
  course('kingfisher', 'Kingfisher', K, {
    difficulty: 2,
    plays: 168,
    description: 'Nine classic holes that reward a true line and the right weight.',
    features: ['slopes', 'terrain', 'walls'],
  }),
  course('garden', "Lena's Garden", pick(K, 1, 3, 5, 7, 2, 8), {
    source: 'friends',
    authorName: 'lena',
    plays: 41,
    description: 'Six tight greens round the flower beds.',
    played: true,
    features: ['slopes', 'walls'],
  }),
  course('harbour', 'Harbour Loop', pick(G, 2, 4, 6, 8, 1, 3, 5, 7, 0), {
    source: 'community',
    authorName: 'harbourmaster',
    difficulty: 2,
    plays: 96,
    description: 'Bumpers, a narrow bridge and the long way round.',
    features: ['bridge', 'bumpers', 'walls'],
  }),
  course('volcano', 'Volcano', pick(K, 8, 6, 4, 2, 0, 7, 5, 3, 1), {
    source: 'community',
    authorName: 'magma',
    difficulty: 3,
    plays: 57,
    description: 'Steep slopes and a cup on the summit.',
    features: ['slopes', 'terrain', 'walls'],
  }),
  course('backyard', 'Backyard Nine', pick(G, 0, 1, 2), {
    source: 'mine',
    authorName: 'Admin',
    difficulty: 1,
    plays: 3,
    description: 'Three quick holes for a warm-up.',
  }),
  course('pier', 'Pier Pressure', pick(K, 0, 4, 8, 3), {
    source: 'community',
    authorName: 'gull',
    difficulty: 3,
    plays: 12,
    features: ['walls'],
  }),
  course('meadow', 'Meadow Run', pick(G, 5, 6, 7, 8, 3), {
    source: 'friends',
    authorName: 'max',
    difficulty: 1,
    plays: 8,
    description: 'Wide fairways, gentle hills.',
    features: ['slopes', 'walls'],
  }),
]

/** The catalog, answered from COURSES: source, played, sort and paging, as the server does. */
async function mockCatalog(page: Page, opts: { empty?: boolean; hold?: boolean } = {}): Promise<void> {
  await page.route('**/api/minigolf/browse**', async (r: Route) => {
    if (opts.hold) return // never answered: the loading state
    const q = new URL(r.request().url()).searchParams
    let list = opts.empty ? [] : COURSES.map(c => c.card)
    const source = q.get('source')
    if (source) list = list.filter(c => c.source === source)
    if (q.get('played') === 'true') list = list.filter(c => c.lastPlayedAt)
    const features = q.get('features')?.split(',') ?? []
    list = list.filter(c => features.every(f => c.features.includes(f)))
    if (q.get('sort') === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name))
    else list = [...list].sort((a, b) => b.plays - a.plays)
    const offset = Number(q.get('offset') ?? 0)
    const limit = Number(q.get('limit') ?? 24)
    await r.fulfill({
      json: {
        courses: list.slice(offset, offset + limit),
        total: list.length,
        ...(offset === 0 && { features: ['bridge', 'bumpers', 'slopes', 'terrain', 'walls'] }),
      },
    })
  })
  await page.route('**/api/minigolf/courses/*/preview', async (r: Route) => {
    const id = new URL(r.request().url()).pathname.split('/').at(-2)
    const c = COURSES.find(x => x.card.id === id)
    await (c ? r.fulfill({ json: { course: c.card, holes: c.holes } }) : r.fulfill({ status: 404, json: { error: 'not found' } }))
  })
}

const SIZES: [string, View][] = [
  ['desktop', VIEW.wide],
  ['phone', VIEW.phone],
]

for (const [size, view] of SIZES) {
  test(`the course selector and Choose a course, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await mockCatalog(page)
    await page.goto('/#/play?course=greenhorn')
    const card = page.getByRole('button', { name: 'Change course' })
    await card.waitFor()
    await card.scrollIntoViewIfNeeded()
    await shot(page, `minigolf-courses/selector-${size}.png`)

    await card.click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('radio', { name: /Lena's Garden/ }).click()
    await dialog.getByRole('button', { name: 'Hole 2, par' }).first().click()
    await shot(page, `minigolf-courses/picker-${size}.png`)
    await ctx.close()
  })

  test(`the Browse page, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await mockCatalog(page)
    await page.goto('/#/play/minigolf/courses')
    await page.getByRole('list', { name: 'Courses' }).waitFor()
    await shot(page, `minigolf-courses/browse-${size}.png`)

    await page.goto('/#/play/minigolf/courses?source=community&features=walls')
    await page.getByRole('list', { name: 'Courses' }).waitFor()
    await shot(page, `minigolf-courses/browse-filtered-${size}.png`)

    await page.getByRole('button', { name: 'Preview Harbour Loop' }).click()
    await page.getByRole('dialog').getByText('Hole 1 of 9').waitFor()
    await shot(page, `minigolf-courses/preview-${size}.png`)

    // The 3D view: straight down on the middle of the hole, the whole hole in view
    await page.getByRole('dialog').getByRole('button', { name: '3D', exact: true }).click()
    await page.getByRole('dialog').locator('canvas').waitFor()
    await shot(page, `minigolf-courses/preview-3d-${size}.png`, { settle: 2500 })
    await ctx.close()
  })
}

test('the Browse page while loading and with nothing found', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  await mockCatalog(page, { hold: true })
  await page.goto('/#/play/minigolf/courses')
  await page.getByText('Loading courses').waitFor()
  // A held answer never lets the network go idle, which shot() waits for; take it as it is
  await closeToasts(page)
  await page.waitForTimeout(600)
  await page.screenshot({ path: docPath('minigolf-courses/browse-loading-desktop.png'), animations: 'disabled', caret: 'hide' })
  await page.unrouteAll({ behavior: 'ignoreErrors' })

  await mockCatalog(page, { empty: true })
  await page.goto('/#/play/minigolf/courses?difficulty=3&played=no')
  await page.getByText('No course matches these filters.').waitFor()
  await shot(page, 'minigolf-courses/browse-empty-desktop.png')
  await ctx.close()
})
