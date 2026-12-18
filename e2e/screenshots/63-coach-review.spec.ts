import { test, expect, type Page } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// The Coach page's Review list (Coach-Review.dc.html) as Admin sees it, its legs mocked: four games,
// each with its legs, grades and what the coach found. COACH_SHOTS=before names the files for the
// code before the list was grouped by game.

const suffix = process.env.COACH_SHOTS === 'before' ? '-before' : ''
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
const X01 = { startScore: 501, inMode: 'straight', outMode: 'double', firstTo: 2 }
type Grade = 'A' | 'B' | 'C' | 'D' | null

function leg(
  game: {
    id: string
    at: number
    opponents: string[]
    ranked: boolean
    lobby: string | null
    won: boolean | null
    legsWon: number
    legsPlayed: number
  },
  n: number,
  f: { won: boolean; darts: number; average: number; low?: number; setups?: number; missed?: number; grades: [Grade, Grade, Grade] },
) {
  const [scoring, setup, doubling] = f.grades
  const lowVisits = f.low ?? 0
  const badSetups = f.setups ?? 0
  const missedDoubles = f.missed ?? 0
  return {
    gameId: game.id,
    leg: n,
    finishedAt: ago(game.at),
    opponents: game.opponents,
    config: X01,
    ranked: game.ranked,
    lobby: game.lobby,
    gameWon: game.won,
    legsWon: game.legsWon,
    legsPlayed: game.legsPlayed,
    won: f.won,
    darts: f.darts,
    average: f.average,
    lowVisits,
    badSetups,
    missedDoubles,
    clean: lowVisits + badSetups + missedDoubles === 0,
    grades: { scoring, setup, doubling },
  }
}

const friday = { id: 'g4', at: 20, opponents: ['Lena'], ranked: false, lobby: 'Friday darts', won: false, legsWon: 1, legsPlayed: 3 }
const ranked = { id: 'g3', at: 60 * 24, opponents: ['Anna K.'], ranked: true, lobby: null, won: true, legsWon: 2, legsPlayed: 3 }
const party = { id: 'g2', at: 60 * 24 * 3, opponents: ['Max', 'Sophie'], ranked: false, lobby: null, won: false, legsWon: 1, legsPlayed: 2 }
const solo = { id: 'g1', at: 60 * 24 * 4, opponents: [], ranked: false, lobby: null, won: true, legsWon: 1, legsPlayed: 1 }

const LEGS = [
  leg(friday, 2, { won: false, darts: 21, average: 71.0, setups: 1, missed: 2, grades: ['B', 'C', 'D'] }),
  leg(friday, 1, { won: true, darts: 15, average: 100.2, grades: ['A', 'A', 'A'] }),
  leg(friday, 0, { won: false, darts: 18, average: 83.5, low: 1, grades: ['B', null, 'C'] }),
  leg(ranked, 2, { won: true, darts: 19, average: 79.1, setups: 1, grades: ['B', 'C', 'A'] }),
  leg(ranked, 1, { won: false, darts: 27, average: 55.7, low: 4, missed: 3, grades: ['D', 'B', 'D'] }),
  leg(ranked, 0, { won: true, darts: 24, average: 62.6, setups: 2, missed: 1, grades: ['C', 'D', 'B'] }),
  leg(party, 1, { won: true, darts: 17, average: 88.4, grades: ['A', 'B', 'A'] }),
  leg(party, 0, { won: false, darts: 22, average: 68.3, low: 3, grades: ['C', 'B', null] }),
  leg(solo, 0, { won: true, darts: 20, average: 75.2, missed: 1, grades: ['B', 'A', 'B'] }),
]

const PAGE = {
  counts: { legs: 50, lowVisits: 31, badSetups: 18, missedDoubles: 84, dartsAtDouble: 118, checkouts: 34, cleanLegs: 9 },
  legs: LEGS,
  nextCursor: 'more',
  updatedAt: ago(20),
  pending: 0,
}

async function mock(page: Page) {
  await page.route('**/api/coach/legs?*', route => route.fulfill({ json: PAGE }))
  await page.route('**/api/coach/average', route => route.fulfill({ json: { average: 64.2 } }))
}

test('coach review list', async ({ browser }) => {
  for (const [view, file] of [
    [{ ...VIEW.wide, height: 1500 }, `coach/review-desktop${suffix}.png`],
    [{ ...VIEW.phone, height: 2400 }, `coach/review-phone${suffix}.png`],
  ] as const) {
    const { ctx, page } = await open(browser, 'admin', view)
    await mock(page)
    await page.goto('/#/coach')
    await expect(page.getByText('vs Anna K.').filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 })
    await shot(page, file)
    await ctx.close()
  }
})
