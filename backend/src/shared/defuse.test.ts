import { describe, expect, it } from 'vitest'
import { seededRng } from './rng.js'
import {
  GAUGE,
  PRESETS,
  bombScore,
  colourOf,
  deal,
  dealable,
  finishable,
  finishableNumbers,
  routeFor,
  scoreDart,
  specOf,
  specProblem,
  wireScore,
  type Preset,
} from './defuse.js'

const d = (number: number, multiplier: number) => ({ segment: { number, multiplier }, score: number * multiplier })
const MISS = d(0, 0)
const PRESET_KEYS: Preset[] = ['easy', 'normal', 'medium', 'hard', 'extreme']

describe('scoreDart', () => {
  it('counts down like X01 and cuts on any dart', () => {
    expect(scoreDart(57, d(17, 1), '25_50')).toBe(40)
    expect(scoreDart(20, d(20, 1), '25_50')).toBe(0)
    expect(scoreDart(60, d(20, 3), '25_50')).toBe(0)
    expect(scoreDart(1, d(1, 1), '25_50')).toBe(0)
  })

  it('busts only below 0, never on a miss', () => {
    expect(scoreDart(10, d(11, 1), '25_50')).toBe('bust')
    expect(scoreDart(21, d(20, 1), '25_50')).toBe(1)
    expect(scoreDart(40, MISS, '25_50')).toBe(40)
  })

  it('scores the outer bull 50 under 50/50', () => {
    expect(scoreDart(75, d(25, 1), '25_50')).toBe(50)
    expect(scoreDart(75, d(25, 1), '50_50')).toBe(25)
  })
})

// Every way to throw up to three darts, scored by hand: the tables must agree with it
const BOARD = [...Array.from({ length: 20 }, (_, i) => [1, 2, 3].map(m => d(i + 1, m))).flat(), d(25, 1), d(50, 1)]
const SEQS = [
  ...BOARD.map(a => [a]),
  ...BOARD.flatMap(a => BOARD.map(b => [a, b])),
  ...BOARD.flatMap(a => BOARD.flatMap(b => BOARD.map(c => [a, b, c]))),
]
const points = (x: (typeof BOARD)[number], bull: '25_50' | '50_50') => (x.segment.number === 25 && bull === '50_50' ? 50 : x.score)

describe('the number tables', () => {
  it('agree with every way to throw three darts', () => {
    for (const bull of ['25_50', '50_50'] as const) {
      const totals = [...new Set(SEQS.map(seq => seq.reduce((n, x) => n + points(x, bull), 0)))].sort((a, b) => a - b)
      expect(finishableNumbers(bull)).toEqual(totals)
    }
  })

  it('leave out what three darts cannot reach', () => {
    for (const n of [163, 166, 169, 172, 173, 175, 176, 178, 179]) expect(finishable(n, '25_50')).toBe(false)
    expect(finishable(180, '25_50')).toBe(true)
  })

  it('count darts', () => {
    expect(finishable(60, '25_50', 1)).toBe(true)
    expect(finishable(61, '25_50', 1)).toBe(false)
    expect(finishable(120, '25_50', 2)).toBe(true)
    expect(finishable(121, '25_50', 2)).toBe(false)
  })
})

describe('routeFor', () => {
  it("is the gauge's cheapest cut, big darts first, then the singles", () => {
    expect(routeFor(40, 3, '25_50')).toEqual(['S20', 'S20'])
    expect(routeFor(57, 3, '25_50')).toEqual(['S20', 'S20', 'S17'])
    expect(routeFor(60, 3, '25_50')).toEqual(['S20', 'S20', 'S20'])
    for (const n of [40, 57, 60]) expect(colourOf(n, '25_50')).toBe('grey')
    expect(routeFor(72, 3, '25_50')).toEqual(['D20', 'S20', 'S12'])
    expect(routeFor(120, 3, '25_50')).toEqual(['T20', 'D20', 'S20'])
    expect(colourOf(72, '25_50')).toBe('blue')
    expect(colourOf(120, '25_50')).toBe('yellow')
    expect(routeFor(40, 1, '25_50')).toEqual(['D20'])
    expect(routeFor(74, 3, '25_50')).toEqual(['D20', 'S20', 'S14'])
    for (const n of finishableNumbers('25_50'))
      expect(routeFor(n, 3, '25_50')?.slice().sort(), `${n}`).toEqual(wireScore(n, '25_50')!.route.slice().sort())
  })

  it('cuts the wire within the darts left', () => {
    expect(routeFor(19, 1, '25_50')).toEqual(['S19'])
    expect(routeFor(180, 3, '25_50')).toEqual(['T20', 'T20', 'T20'])
    expect(routeFor(180, 2, '25_50')).toBeNull()
    const labels = new Map(
      BOARD.map(x => [
        x.segment.number === 50 ? 'Bull' : x.segment.number === 25 ? '25' : `${'SDT'[x.segment.multiplier - 1]}${x.segment.number}`,
        x,
      ]),
    )
    for (const n of finishableNumbers('25_50')) {
      let left: number | 'bust' = n
      for (const l of routeFor(n, 3, '25_50')!) left = left === 'bust' ? left : scoreDart(left, labels.get(l)!, '25_50')
      expect(left, `${n}`).toBe(0)
    }
  })
})

describe('the difficulty gauge', () => {
  // A route's score by hand: each dart its bed, plus the finish when the last dart isn't a single
  const bed = (x: (typeof BOARD)[number]) =>
    x.segment.number === 50
      ? GAUGE.dart.bull
      : x.segment.number === 25
        ? GAUGE.dart.outerBull
        : [0, GAUGE.dart.single, GAUGE.dart.double, GAUGE.dart.treble][x.segment.multiplier]
  const scoreOf = (seq: (typeof BOARD)[number][]) => {
    const last = seq.at(-1)!
    return seq.reduce((n, x) => n + bed(x), 0) + (last.segment.multiplier === 1 && last.segment.number < 25 ? 0 : GAUGE.finish)
  }

  it('scores every number by its cheapest way to cut it', () => {
    const byHand = new Map<number, number>()
    for (const seq of SEQS) {
      const total = seq.reduce((n, x) => n + x.score, 0)
      byHand.set(total, Math.min(byHand.get(total) ?? Infinity, scoreOf(seq)))
    }
    for (let n = 1; n <= 180; n++) expect(wireScore(n, '25_50')?.score ?? null, `${n}`).toBe(byHand.get(n) ?? null)
  })

  it.each([
    [60, 3, ['S20', 'S20', 'S20']],
    [74, 5, ['S14', 'D20', 'S20']], // a single last: no finish to hit
    [90, 6, ['S10', 'T20', 'S20']],
    [117, 8], // T19 D20 S20
    [180, 13],
  ] as const)('%i scores %i', (n, score, route?: readonly string[]) => {
    const got = wireScore(n, '25_50')!
    expect(got.score).toBe(score)
    if (route) expect(got.route).toEqual(route)
  })

  it('colours a number by its score: grey singles only, blue one double or treble, yellow more', () => {
    expect([1, 60, 61, 100, 101, 140, 180].map(n => colourOf(n, '25_50'))).toEqual([
      'grey',
      'grey',
      'blue',
      'blue',
      'yellow',
      'yellow',
      'yellow',
    ])
  })
})

describe('bombs', () => {
  it('deal the presets', () => {
    for (const spec of Object.values(PRESETS)) expect(specProblem(spec, '25_50')).toBeNull()
  })

  it('give each preset its calibrated time', () => {
    expect(PRESET_KEYS.map(p => [PRESETS[p].wires.length, PRESETS[p].timeS])).toEqual([
      [5, 375],
      [6, 540],
      [6, 450],
      [7, 465],
      [8, 540],
    ])
  })

  it('colour each wire by its number', () => {
    for (let seed = 0; seed < 200; seed++)
      for (const w of deal(PRESETS.extreme, '25_50', seededRng(seed), GAUGE.presets.extreme))
        expect(colourOf(w.number, '25_50')).toBe(w.colour)
  })

  it('deal a fixed number as it is, coloured by how hard it is', () => {
    const custom = { ...PRESETS.normal, wires: [40, 90, 'yellow', 'grey'] as (number | 'yellow' | 'grey')[] }
    const bomb = deal(specOf({ difficulty: 'custom', custom }), '25_50', seededRng(1))
    expect(bomb.slice(0, 2)).toEqual([
      { colour: 'grey', number: 40 },
      { colour: 'blue', number: 90 },
    ])
    expect(bomb[2].colour).toBe('yellow')
  })

  it('refuse a bomb they cannot deal', () => {
    const custom = { ...PRESETS.normal, wires: ['blue', 'grey', 'grey', 'grey'] as const }
    expect(specProblem({ ...custom, wires: [...custom.wires] }, '25_50')).toBeNull()
    expect(specProblem({ ...custom, wires: ['blue', 'grey', 'grey'] }, '25_50')).not.toBeNull()
    expect(specProblem({ ...custom, wires: [179, 'grey', 'grey', 'grey'] }, '25_50')).toMatch(/179/)
    expect(specProblem({ ...custom, wires: [181, 'grey', 'grey', 'grey'] }, '25_50')).not.toBeNull()
    expect(specProblem({ ...custom, wires: ['random', 'grey', 'grey', 'grey'], colours: [] }, '25_50')).not.toBeNull()
    expect(specProblem({ ...custom, wires: [...custom.wires], timeS: 61 }, '25_50')).not.toBeNull()
  })
})

describe('the presets deal a fixed mix of colours', () => {
  const mix = (preset: Preset, seed: number) => {
    const wires = deal(PRESETS[preset], '25_50', seededRng(seed), GAUGE.presets[preset])
    const count = (c: string) => wires.filter(w => w.colour === c).length
    return { wires, counts: [count('grey'), count('blue'), count('yellow')] }
  }

  it.each([
    ['easy', [5, 0, 0]],
    ['normal', [3, 3, 0]],
    ['medium', [2, 4, 0]],
    ['hard', [2, 4, 1]],
    ['extreme', [1, 4, 3]],
  ] as const)('%s: grey, blue, yellow %j, in a random order', (preset, counts) => {
    const orders = new Set<string>()
    for (let seed = 1; seed <= 40; seed++) {
      const m = mix(preset, seed)
      expect(m.counts).toEqual(counts)
      orders.add(m.wires.map(w => w.colour).join())
    }
    if (preset !== 'easy') expect(orders.size).toBeGreaterThan(1)
  })

  it('Hard and Extreme end on a yellow wire', () => {
    for (let seed = 1; seed <= 40; seed++)
      for (const p of ['hard', 'extreme'] as const) expect(mix(p, seed).wires.at(-1)?.colour).toBe('yellow')
  })

  it('a Custom bomb copied from Normal keeps its wire order', () => {
    const custom = {
      ...PRESETS.normal,
      wires: ['yellow' as const, 'grey' as const, 'grey' as const, 'grey' as const, 'grey' as const, 'blue' as const],
    }
    for (let seed = 1; seed <= 20; seed++) {
      const colours = deal(specOf({ difficulty: 'custom', custom }), '25_50', seededRng(seed)).map(w => w.colour)
      expect(colours).toEqual(custom.wires)
    }
  })
})

describe('the presets deal within their gauge', () => {
  it.each(PRESET_KEYS)('%s over 10k seeds', preset => {
    const gauge = GAUGE.presets[preset]
    const totals = new Set<number>()
    const numbers = new Set<number>()
    for (let seed = 0; seed < 10_000; seed++) {
      const bomb = deal(PRESETS[preset], '25_50', seededRng(seed), gauge)
      totals.add(bombScore(bomb, '25_50'))
      for (const w of bomb) numbers.add(w.number)
    }
    for (const t of totals) expect(t).toSatisfy((t: number) => t >= gauge.budget.min && t <= gauge.budget.max)
    for (const n of numbers) expect(wireScore(n, '25_50')!.score, `${n}`).toBeLessThanOrEqual(gauge.wireMax)
  })

  it('Normal never deals a wire like 90 or 117: nothing past 80, no treble needed', () => {
    for (const c of ['grey', 'blue'] as const) {
      const numbers = dealable(c, '25_50', GAUGE.presets.normal)
      expect(numbers.at(-1)).toBeLessThanOrEqual(80)
      for (const n of numbers)
        expect(
          wireScore(n, '25_50')!.route.some(r => r.startsWith('T')),
          `${n}`,
        ).toBe(false)
    }
  })

  it('deals the same bomb from the same seed', () =>
    expect(deal(PRESETS.hard, '25_50', seededRng(3), GAUGE.presets.hard)).toEqual(
      deal(PRESETS.hard, '25_50', seededRng(3), GAUGE.presets.hard),
    ))
})
