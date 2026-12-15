import { test, expect, type Page } from '@playwright/test'
import { VIEW, open, shot, userId, type View } from './helpers.js'
import { MISSIONS } from './missionFixtures.js'

// The Create page (Create, Create-Phone artboards); docs/create/<scene>-<size>.png. Its list is answered
// here with the artboard's creations, so the shots don't depend on what the seed holds.

const day = (d: number, h = 12) => new Date(Date.UTC(2026, 11, d, h)).toISOString()
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
const yesterday = () => new Date(Date.now() - 26 * 3_600_000).toISOString()

type Pt = [number, number]
const hole = (name: string, par: number, outline: Pt[], tee: Pt, cup: Pt, walls: Pt[][] = []) => ({
  id: name,
  name,
  par,
  outline,
  walls: walls.map(points => ({ points })),
  bumpers: [],
  slopes: [],
  tee,
  cup: { at: cup, r: 80 },
})
const SWITCHBACK = hole(
  'Switchback',
  4,
  [
    [0, 0],
    [2400, 0],
    [2400, 700],
    [700, 700],
    [700, 1300],
    [2400, 1300],
    [2400, 2000],
    [0, 2000],
  ],
  [300, 300],
  [2200, 1650],
)
const LANTERN = hole(
  'Lantern Row',
  3,
  [
    [0, 0],
    [3000, 0],
    [3000, 900],
    [0, 900],
  ],
  [250, 450],
  [2750, 450],
  [
    [
      [1000, 0],
      [1000, 600],
    ],
    [
      [1900, 300],
      [1900, 900],
    ],
  ],
)
const DOGLEG = hole(
  'Dogleg',
  3,
  [
    [0, 1200],
    [1400, 1200],
    [1400, 0],
    [2100, 0],
    [2100, 2000],
    [0, 2000],
  ],
  [300, 1600],
  [1750, 400],
)

const KEYHOLE = hole(
  'Keyhole',
  3,
  [
    [0, 0],
    [900, 0],
    [900, 1400],
    [1400, 1400],
    [1400, 2000],
    [0, 2000],
  ],
  [300, 1750],
  [1150, 1700],
)

const row = (h: ReturnType<typeof hole>, o: Record<string, unknown>) => ({
  id: h.id,
  ownerUserId: 'me',
  published: h,
  draft: null,
  version: 1,
  updatedAt: day(20),
  publishedAt: day(20),
  usedBy: 0,
  ...o,
})

async function creations(page: Page) {
  const me = await userId(page)
  const mission = (name: string, o: Record<string, unknown>) => ({
    id: `m-${name}`,
    mission: MISSIONS.find(m => m.name === name),
    visibility: 'private',
    official: false,
    author: { id: me, name: 'Admin' },
    plays: 0,
    yourBest: null,
    friendsBest: null,
    tries: 0,
    hidden: null,
    canEdit: true,
    createdAt: day(1),
    updatedAt: day(1),
    ...o,
  })
  const friend = (name: string, author: string) =>
    mission(name, { author: { id: `u-${author}`, name: author }, canEdit: false, visibility: 'friends' })
  return {
    missions: [
      mission('Tungsten Gauntlet', { updatedAt: hoursAgo(2), draft: true, tested: false }),
      mission('Ton Machine', { visibility: 'public', plays: 41, updatedAt: '2026-11-28T09:00:00.000Z' }),
      mission('Double Trouble Drill', { updatedAt: '2026-11-14T12:00:00.000Z' }),
    ],
    sharedMissions: [friend('Bull Rush', 'Anna K.'), friend('Shanghai Night', 'Lena')],
    holes: [
      row(SWITCHBACK, { published: null, draft: SWITCHBACK, publishedAt: null, updatedAt: yesterday() }),
      row(LANTERN, { usedBy: 2, updatedAt: day(10) }),
      row(DOGLEG, { usedBy: 1, updatedAt: day(9) }),
    ],
    courses: [
      {
        id: 'c-friday',
        ownerUserId: me,
        authorName: 'Admin',
        visibility: 'public',
        published: { name: 'Friday Night Nine', description: '', difficulty: 2, holeIds: ['Lantern Row', 'Dogleg'] },
        draft: null,
        version: 3,
        updatedAt: day(3),
        publishedAt: day(3),
        hasChanges: false,
        builtIn: false,
        moderation: null,
      },
    ],
    coursePlays: { 'c-friday': 23 },
    sharedCourses: [
      {
        id: 'c-labyrinth',
        ownerUserId: 'u-lena',
        authorName: 'Lena',
        visibility: 'friends',
        published: { name: 'Lena’s Labyrinth', description: '', difficulty: 2, holeIds: ['Keyhole', 'Dogleg-L'] },
        version: 1,
        updatedAt: day(2),
        publishedAt: day(2),
      },
    ],
    sharedHoles: [
      row({ ...KEYHOLE }, { ownerUserId: 'u-lena', draft: null }),
      row({ ...DOGLEG, id: 'Dogleg-L' }, { ownerUserId: 'u-lena', draft: null }),
    ],
  }
}

async function openCreate(page: Page, body: unknown): Promise<void> {
  await page.route('**/api/creations', r => r.fulfill({ json: body }))
  await page.goto('/#/create')
  await expect(page.getByRole('list', { name: 'Start something new' })).toBeVisible()
}

const SIZES: [string, View][] = [
  ['desktop', VIEW.wide],
  ['tablet', VIEW.tablet],
  ['phone', { ...VIEW.phone, height: 1300 }],
]

for (const [size, view] of SIZES) {
  test(`the Create page, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await openCreate(page, await creations(page))
    await expect(page.getByText('Tungsten Gauntlet').first()).toBeVisible()
    await shot(page, `create/create-${size}.png`)
    await ctx.close()
  })
}

for (const [size, view] of [SIZES[0], SIZES[2]] as const) {
  test(`the Create page with nothing made yet, ${size}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 'admin', view)
    await openCreate(page, {
      missions: [],
      sharedMissions: [],
      holes: [],
      courses: [],
      coursePlays: {},
      sharedCourses: [],
      sharedHoles: [],
    })
    await expect(page.getByText('Nothing here yet.')).toBeVisible()
    await shot(page, `create/empty-${size}.png`)
    await ctx.close()
  })
}

test('the Create page filtered to drafts, and a card’s menu', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'admin', VIEW.wide)
  await openCreate(page, await creations(page))
  await page.getByRole('button', { name: /^Drafts/ }).click()
  await expect(page.getByRole('list', { name: 'Your creations' }).getByRole('listitem')).toHaveCount(2)
  await page.getByRole('button', { name: 'More for Switchback' }).click()
  await expect(page.getByRole('menuitem', { name: 'Duplicate' })).toBeVisible()
  await shot(page, 'create/drafts-menu-desktop.png')
  await ctx.close()
})
