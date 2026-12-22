// The six missions of the Missions artboards, as plain definitions for the screenshot scenes.
// Nothing ships in code: the scenes mock the list and make the mission a game needs through the API.
import type { Page } from '@playwright/test'
import { userId } from './helpers.js'

const numbers = (ring: '' | 'S' | 'D' | 'T'): string[] => Array.from({ length: 20 }, (_, i) => `${ring}${i + 1}`)
const shanghai = (n: number) => ({
  type: 'hit',
  targets: [`S${n}`, `D${n}`, `T${n}`],
  hits: 1,
  inARow: false,
  order: 'any',
  within: 'visit',
})

const base = { order: 'any', onFail: 'retry', pause: true, rankBy: 'time' }

export const MISSIONS: Record<string, unknown>[] = [
  {
    ...base,
    name: 'Around the Clock Sprint',
    description: '1 to 20, then the bull. Every dart counts.',
    difficulty: 'medium',
    rankBy: 'darts',
    steps: [{ type: 'hit', targets: [...numbers(''), 'B'], hits: 1, inARow: false, order: 'in_order', within: 40 }],
  },
  {
    ...base,
    name: 'Bull Rush',
    description: 'All about the middle of the board.',
    difficulty: 'easy',
    timeLimit: 300,
    steps: [
      { type: 'hit', targets: ['B'], hits: 5, inARow: false, order: 'any' },
      { type: 'hit', targets: ['DB'], hits: 2, inARow: false, order: 'any' },
      { type: 'checkout', start: 50, maxDarts: 3, finish: 'double' },
    ],
  },
  {
    ...base,
    name: 'Double Trouble Drill',
    description: 'Every double once, then a classic finish.',
    difficulty: 'medium',
    timeLimit: 600,
    steps: [
      { type: 'hit', targets: numbers('D'), hits: 1, inARow: false, order: 'any' },
      { type: 'checkout', start: 40, maxDarts: 3, finish: 'double' },
    ],
  },
  {
    ...base,
    name: 'Ton Machine',
    description: 'Heavy scoring, then keep it up.',
    difficulty: 'medium',
    order: 'in_order',
    steps: [
      { type: 'visits', compare: 'at_least', points: 100, visits: 5, inARow: true },
      { type: 'average', average: 60, visits: 10 },
    ],
  },
  {
    ...base,
    name: 'Shanghai Night',
    description: 'Single, double and treble of a number in one visit, three times.',
    difficulty: 'hard',
    order: 'in_order',
    timeLimit: 1800,
    steps: [shanghai(20), shanghai(19), shanghai(18)],
  },
  {
    ...base,
    name: 'Tungsten Gauntlet',
    description: 'Big fish, a perfect 20s streak and a tricky finish route. Good luck.',
    difficulty: 'hard',
    timeLimit: 900,
    steps: [
      { type: 'checkout', start: 170, maxDarts: 8, finish: 'double' },
      { type: 'hit', targets: ['S20'], hits: 9, inARow: true, order: 'any' },
      { type: 'hit', targets: ['D11', 'B', 'D6'], hits: 1, inARow: false, order: 'in_order', within: 9 },
    ],
  },
]

export type Card = { id: string; mission: { name: string; difficulty: string }; [k: string]: unknown }
const best = (timeMs: number, darts = 40) => ({ userId: 'u-best', name: 'Lena', timeMs, darts, achievedAt: '2026-11-20T19:00:00.000Z' })

// The artboard's six cards
export async function artboardCards(page: Page): Promise<Card[]> {
  const me = await userId(page)
  const by = (name: string): Card => {
    const mission = MISSIONS.find(m => m.name === name) as Card['mission']
    return {
      id: `official-${name}`,
      mission,
      visibility: 'public',
      official: true,
      author: null,
      plays: 12,
      yourBest: null,
      friendsBest: null,
      hidden: null,
      canEdit: false,
      createdAt: '2026-11-20T10:00:00.000Z',
      updatedAt: '2026-11-20T10:00:00.000Z',
    }
  }
  const author = (id: string, name: string) => ({ official: false, author: { id, name }, visibility: 'public' })
  return [
    { ...by('Tungsten Gauntlet'), ...author(me, 'Admin'), id: 'm-tungsten', canEdit: true, yourBest: null, friendsBest: null },
    {
      ...by('Double Trouble Drill'),
      ...author('u-lena', 'Lena'),
      id: 'm-double',
      canEdit: false,
      yourBest: best(462_000),
      friendsBest: best(415_000),
    },
    { ...by('Ton Machine'), ...author('u-max', 'Max'), id: 'm-ton', canEdit: false, yourBest: null, friendsBest: best(490_000) },
    {
      ...by('Bull Rush'),
      ...author('u-anna', 'Anna K.'),
      id: 'm-bull',
      canEdit: false,
      yourBest: best(198_000),
      friendsBest: best(171_000),
    },
    { ...by('Around the Clock Sprint'), yourBest: best(600_000, 38), friendsBest: best(540_000, 31) },
    { ...by('Shanghai Night'), ...author('u-tom', 'Tom'), id: 'm-shanghai', canEdit: false, yourBest: null, friendsBest: best(860_000) },
    // Ton Machine: tried twice, never completed
  ].map(c => ({ ...c, tries: c.id === 'm-ton' ? 2 : 0 }))
}

export async function mockList(page: Page, cards: Card[]): Promise<void> {
  await page.route('**/api/missions?*', r => {
    const q = new URL(r.request().url()).searchParams
    const filter = q.get('filter') ?? 'all'
    const difficulty = q.get('difficulty')
    const list =
      filter === 'mine'
        ? cards.slice(0, 1)
        : filter === 'friends'
          ? cards.slice(1, 4).concat(cards[5])
          : filter === 'completed'
            ? []
            : cards
    return r.fulfill({ json: { missions: difficulty ? list.filter(c => c.mission.difficulty === difficulty) : list } })
  })
  await page.route('**/api/missions/*/highscores', r =>
    r.fulfill({
      json: {
        highscores: [
          { ...best(598_000), userId: 'u-lena', name: 'Lena' },
          { ...best(667_000), userId: 'me', name: 'You' },
          { ...best(684_000), userId: 'u-max', name: 'Max' },
          { ...best(785_000), userId: 'u-anna', name: 'Anna K.' },
        ],
      },
    }),
  )
}
