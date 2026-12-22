import { describe, it, expect } from 'vitest'
import type { ChallengeGame, Checkout, Seg, Visit } from '../progression/challenges.js'
import { ACHIEVEMENTS, tierOf, xpForTiers } from '../shared/achievements.js'
import { achievementDeltas, biggestTierFirst } from './rules.js'

const T20: Seg = { n: 20, m: 3 }
const BULL: Seg = { n: 25, m: 2 }
const D = (n: number): Seg => ({ n, m: 2 })
const T = (n: number): Seg => ({ n, m: 3 })
const S = (n: number): Seg => ({ n, m: 1 })
const visit = (scored: number, segs: Seg[] = [], bust = false): Visit => ({ leg: 0, segs, scored, bust })
const checkout = (value: number, last: Seg, prev?: Seg): Checkout => ({ last, value, darts: 9, startScore: 501, ...(prev && { prev }) })
const game = (over: Partial<ChallengeGame>): ChallengeGame => ({
  id: 'g',
  mode: 'x01',
  qualifies: true,
  won: true,
  boardDarts: 30,
  visits: [],
  checkouts: [],
  legResults: [],
  maxDeficit: 0,
  average: null,
  ...over,
})

describe('achievementDeltas', () => {
  const cases: [string, Partial<ChallengeGame>, Record<string, number>][] = [
    ['two 180s', { visits: [visit(180, [T20, T20, T20]), visit(180, [T20, T20, T20]), visit(60)] }, { 'x01.180': 2, 'x01.tonPlus': 2 }],
    ['a bust of 180 does not count', { visits: [visit(180, [T20, T20, T20], true)] }, {}],
    ['170 out on the bull', { checkouts: [checkout(170, BULL, T20)] }, { 'x01.bigFish': 1, 'x01.tonPlusOut': 1, 'x01.bullFinish': 1 }],
    ['T5 T20 T1 is a royal breakfast', { visits: [visit(78, [T(5), T20, T(1)])] }, { 'x01.royalBreakfast': 1 }],
    ['T1 T5 T20, any order', { visits: [visit(78, [T(1), T(5), T20])] }, { 'x01.royalBreakfast': 1 }],
    ['D5 T20 T1 is not', { visits: [visit(73, [D(5), T20, T(1)])] }, {}],
    ['20 5 1 (26) is only bed and breakfast', { visits: [visit(26, [S(20), S(5), S(1)])] }, { 'x01.bedAndBreakfast': 1 }],
    ['a bust is not', { visits: [visit(78, [T(5), T20, T(1)], true)] }, {}],
    ['78 with other darts is not', { visits: [visit(78, [T(18), T(8), S(0)])] }, {}],
    ['T20 T20 T1 repeats a number: not', { visits: [visit(123, [T20, T20, T(1)])] }, { 'x01.tonPlus': 1 }],
    [
      '130 out on the bull',
      { checkouts: [checkout(130, BULL, { n: 20, m: 1 })] },
      { 'x01.babyFish': 1, 'x01.tonPlusOut': 1, 'x01.bullFinish': 1 },
    ],
    [
      '130 out on the bull sent as 50',
      { checkouts: [checkout(130, { n: 50, m: 1 }, { n: 20, m: 1 })] },
      { 'x01.babyFish': 1, 'x01.tonPlusOut': 1 },
    ],
    ['130 out on a double is no baby fish', { checkouts: [checkout(130, D(20), T20)] }, { 'x01.tonPlusOut': 1 }],
    ['129 out on the bull is no baby fish', { checkouts: [checkout(129, BULL, T20)] }, { 'x01.tonPlusOut': 1, 'x01.bullFinish': 1 }],
    [
      '26 and bullseyes',
      {
        visits: [
          visit(26, [
            { n: 20, m: 1 },
            { n: 5, m: 1 },
            { n: 1, m: 1 },
          ]),
          visit(100, [BULL, BULL, { n: 0, m: 0 }]),
        ],
      },
      { 'x01.bedAndBreakfast': 1, 'x01.bullseye': 2, 'x01.tonPlus': 1 },
    ],
    ['D16 D16 out', { checkouts: [checkout(64, D(16), D(16))] }, { 'x01.doubleTheDoubles': 1 }],
    ['D16 D20 out is two different doubles', { checkouts: [checkout(72, D(20), D(16))] }, {}],
    [
      'bull bull out (25x2 both)',
      { checkouts: [checkout(100, BULL, BULL)] },
      { 'x01.bullFinish': 1, 'x01.tonPlusOut': 1, 'x01.doubleTheDoubles': 1 },
    ],
    [
      'bull as 50 then 25x2',
      { checkouts: [checkout(100, BULL, { n: 50, m: 1 })] },
      { 'x01.bullFinish': 1, 'x01.tonPlusOut': 1, 'x01.doubleTheDoubles': 1 },
    ],
    ['D20, single 20, D20 out: the dart before the last is a single', { checkouts: [checkout(60, D(20), { n: 20, m: 1 })] }, {}],
    ['a miss before the double', { checkouts: [checkout(32, D(16), { n: 0, m: 0 })] }, {}],
    ['a one-dart checkout has no dart before', { checkouts: [checkout(40, D(20))] }, {}],
    ['a double after a single is not two doubles', { checkouts: [checkout(41, D(20), { n: 1, m: 1 })] }, {}],
    ['a leg won on D1', { checkouts: [checkout(2, D(1), { n: 1, m: 1 })] }, { 'x01.madhouse': 1 }],
    ['a game that does not qualify', { qualifies: false, visits: [visit(180)] }, {}],
    ['another mode', { mode: 'atc', visits: [visit(180)] }, {}],
    [
      '121 counts checkouts and bulls',
      { mode: 'p121', checkouts: [checkout(121, BULL, T20)], visits: [visit(0, [BULL])] },
      { 'x01.tonPlusOut': 1, 'x01.bullFinish': 1, 'x01.bullseye': 1 },
    ],
    ['121 has no visit scores: no 180, ton or 26', { mode: 'p121', visits: [visit(180, [T20, T20, T20]), visit(26)] }, {}],
  ]
  it.each(cases)('%s', (_name, over, expected) => {
    expect(Object.fromEntries(achievementDeltas(game(over)))).toEqual(expected)
  })
})

describe('catalogue', () => {
  it('has rising thresholds and a unique id each', () => {
    expect(new Set(ACHIEVEMENTS.map(a => a.id)).size).toBe(ACHIEVEMENTS.length)
    for (const a of ACHIEVEMENTS) expect([...a.thresholds].sort((x, y) => x - y)).toEqual([...a.thresholds])
  })
  it('turns a count into a tier and the XP of the tiers crossed', () => {
    const t = { thresholds: [1, 5, 10, 20, 100] }
    expect([0, 1, 4, 5, 19, 20, 500].map(c => tierOf(t, c))).toEqual([0, 1, 1, 2, 3, 4, 5])
    expect(xpForTiers(0, 2)).toBe(250)
    expect(xpForTiers(2, 2)).toBe(0)
  })
})

describe('biggestTierFirst', () => {
  it('puts the highest tier first and keeps the catalogue order between equals', () => {
    const list = [
      { id: 'a', tier: 1 },
      { id: 'b', tier: 3 },
      { id: 'c', tier: 1 },
      { id: 'd', tier: 2 },
    ]
    expect(biggestTierFirst(list).map(u => u.id)).toEqual(['b', 'd', 'a', 'c'])
  })
})
