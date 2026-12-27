import { describe, expect, it } from 'vitest'
import { seededRng } from './rng.js'
import {
  PRESETS,
  RULE_OF,
  deal,
  specOf,
  dealable,
  deadEnd,
  finishable,
  finishableNumbers,
  routeFor,
  scoreDart,
  specProblem,
  type WireFinish,
  type WireRule,
} from './defuse.js'

const d = (number: number, multiplier: number) => ({ segment: { number, multiplier }, score: number * multiplier })
const MISS = d(0, 0)
const GREY = RULE_OF.grey
const BLUE = RULE_OF.blue
const YELLOW = RULE_OF.yellow

describe('scoreDart', () => {
  it('counts down like X01', () => {
    expect(scoreDart(57, d(17, 1), BLUE, '25_50')).toBe(40)
    expect(scoreDart(40, d(20, 2), YELLOW, '25_50')).toBe(0)
  })

  it('cuts a grey wire on any dart, a blue on a double, treble or the bull, a yellow on a double or the bull', () => {
    expect(scoreDart(20, d(20, 1), GREY, '25_50')).toBe(0)
    expect(scoreDart(20, d(10, 2), GREY, '25_50')).toBe(0)
    expect(scoreDart(40, d(20, 2), BLUE, '25_50')).toBe(0)
    expect(scoreDart(60, d(20, 3), BLUE, '25_50')).toBe(0)
    expect(scoreDart(50, d(50, 1), BLUE, '25_50')).toBe(0)
    expect(scoreDart(50, d(25, 2), YELLOW, '25_50')).toBe(0)
    expect(scoreDart(50, d(50, 1), YELLOW, '25_50')).toBe(0)
  })

  it('busts on the wrong last dart', () => {
    expect(scoreDart(20, d(20, 1), BLUE, '25_50')).toBe('bust')
    expect(scoreDart(25, d(25, 1), BLUE, '25_50')).toBe('bust')
    expect(scoreDart(50, d(25, 1), BLUE, '50_50')).toBe('bust')
    expect(scoreDart(60, d(20, 3), YELLOW, '25_50')).toBe('bust')
    expect(scoreDart(20, d(20, 1), YELLOW, '25_50')).toBe('bust')
  })

  it('busts below 0 and on a dead end', () => {
    expect(scoreDart(10, d(11, 1), GREY, '25_50')).toBe('bust')
    expect(scoreDart(21, d(20, 1), BLUE, '25_50')).toBe('bust')
    expect(scoreDart(22, d(20, 1), BLUE, '25_50')).toBe(2)
    expect(scoreDart(21, d(20, 1), YELLOW, '25_50')).toBe('bust')
    expect(scoreDart(21, d(20, 1), GREY, '25_50')).toBe(1)
  })

  it('never busts on a miss', () => {
    for (const rule of [GREY, BLUE, YELLOW]) expect(scoreDart(40, MISS, rule, '25_50')).toBe(40)
  })

  it('scores the outer bull 50 under 50/50', () => {
    expect(scoreDart(75, d(25, 1), GREY, '25_50')).toBe(50)
    expect(scoreDart(75, d(25, 1), GREY, '50_50')).toBe(25)
  })

  it('knows the dead ends', () => {
    expect([1, 2, 3].map(n => deadEnd(n, 'any'))).toEqual([false, false, false])
    expect([1, 2, 3].map(n => deadEnd(n, 'master'))).toEqual([true, false, false])
    expect([1, 2, 3].map(n => deadEnd(n, 'double'))).toEqual([true, false, false])
  })
})

// Every way to throw up to three darts, scored by hand: the tables must agree with it
const BOARD = [...Array.from({ length: 20 }, (_, i) => [1, 2, 3].map(m => d(i + 1, m))).flat(), d(25, 1), d(50, 1)]
function bruteForce(rule: WireRule, bull: '25_50' | '50_50'): number[] {
  const out = new Set<number>()
  const points = (x: (typeof BOARD)[number]) => (x.segment.number === 25 && bull === '50_50' ? 50 : x.score)
  const lastOk = (x: (typeof BOARD)[number], f: WireFinish) =>
    f === 'any' || x.segment.multiplier === 2 || x.segment.number === 50 || (f === 'master' && x.segment.multiplier === 3)
  const lowest = { any: 1, master: 2, double: 2 }[rule.finish]
  const seqs = [
    ...BOARD.map(a => [a]),
    ...BOARD.flatMap(a => BOARD.map(b => [a, b])),
    ...BOARD.flatMap(a => BOARD.flatMap(b => BOARD.map(c => [a, b, c]))),
  ]
  for (const seq of seqs) {
    const total = seq.reduce((n, x) => n + points(x), 0)
    if (!lastOk(seq[seq.length - 1], rule.finish)) continue
    // Each leave on the way must still be cuttable: not below the lowest finish
    let left = total
    const fine = seq.slice(0, -1).every(x => (left -= points(x)) >= lowest)
    if (fine) out.add(total)
  }
  return [...out].sort((a, b) => a - b)
}

describe('the number tables', () => {
  it.each([
    ['grey', GREY],
    ['blue', BLUE],
    ['yellow', YELLOW],
  ] as const)('%s agrees with every way to throw three darts', (_, rule) => {
    for (const bull of ['25_50', '50_50'] as const) expect(finishableNumbers(rule, bull)).toEqual(bruteForce(rule, bull))
  })

  it('leaves out what yellow cannot finish', () => {
    const yellow = finishableNumbers(YELLOW, '25_50')
    for (const n of [1, 159, 162, 163, 165, 166, 168, 169]) expect(yellow).not.toContain(n)
    expect(yellow.at(-1)).toBe(170)
  })

  it('finishes blue up to 180 on trebles, never from 1', () => {
    const blue = finishableNumbers(BLUE, '25_50')
    expect(blue[0]).toBe(2)
    expect(blue.at(-1)).toBe(180)
    for (const n of [179, 178, 176]) expect(blue).not.toContain(n)
  })

  it('counts darts', () => {
    expect(finishable(60, BLUE, '25_50', 1)).toBe(true)
    expect(finishable(61, BLUE, '25_50', 1)).toBe(false)
    expect(finishable(60, YELLOW, '25_50', 1)).toBe(false)
    expect(finishable(180, BLUE, '25_50', 3)).toBe(true)
    expect(finishable(180, BLUE, '25_50', 2)).toBe(false)
    expect(finishable(110, YELLOW, '25_50', 2)).toBe(true)
    expect(finishable(111, YELLOW, '25_50', 2)).toBe(false)
  })
})

describe('routeFor', () => {
  it('gives the X01 hints for grey and yellow', () => {
    expect(routeFor(40, YELLOW, 3, '25_50')).toEqual(['D20'])
    expect(routeFor(57, YELLOW, 2, '25_50')).toEqual(['S17', 'D20'])
    expect(routeFor(19, GREY, 1, '25_50')).toEqual(['S19'])
  })

  it('finds a master out on a treble', () => {
    expect(routeFor(60, BLUE, 3, '25_50')).toEqual(['T20'])
    expect(routeFor(180, BLUE, 3, '25_50')).toEqual(['T20', 'T20', 'T20'])
    expect(routeFor(180, BLUE, 2, '25_50')).toBeNull()
    expect(routeFor(1, BLUE, 3, '25_50')).toBeNull()
  })

  it('gives only routes that cut the wire', () => {
    const labels = new Map(
      BOARD.map(x => [
        x.segment.number === 50 ? 'Bull' : x.segment.number === 25 ? '25' : `${'SDT'[x.segment.multiplier - 1]}${x.segment.number}`,
        x,
      ]),
    )
    for (const rule of [GREY, BLUE, YELLOW]) {
      for (const n of finishableNumbers(rule, '25_50')) {
        const route = routeFor(n, rule, 3, '25_50')
        expect(route, `${rule.finish} ${n}`).not.toBeNull()
        let left: number | 'bust' = n
        for (const l of route!) left = left === 'bust' ? left : scoreDart(left, labels.get(l)!, rule, '25_50')
        expect(left, `${rule.finish} ${n} ${route!.join(' ')}`).toBe(0)
      }
    }
  })
})

describe('bombs', () => {
  it('deals the presets', () => {
    for (const spec of Object.values(PRESETS)) expect(specProblem(spec, '25_50')).toBeNull()
  })

  it('deals the same bomb from the same seed, every number finishable', () => {
    const a = deal(PRESETS.hard, '25_50', seededRng(7))
    expect(deal(PRESETS.hard, '25_50', seededRng(7))).toEqual(a)
    expect(a).toHaveLength(7)
    expect(a.at(-1)?.colour).toBe('yellow')
    for (let seed = 0; seed < 200; seed++)
      for (const w of deal(PRESETS.hard, '25_50', seededRng(seed))) {
        expect(finishable(w.number, RULE_OF[w.colour], '25_50')).toBe(true)
        expect(dealable(PRESETS.hard, w.colour, '25_50')).toContain(w.number)
      }
  })

  it('refuses a bomb it cannot deal', () => {
    const custom = { ...PRESETS.normal, wires: ['blue', 'grey', 'grey', 'grey'] as const }
    expect(specProblem({ ...custom, wires: [...custom.wires] }, '25_50')).toBeNull()
    expect(specProblem({ ...custom, wires: ['blue', 'grey', 'grey'] }, '25_50')).not.toBeNull()
    expect(specProblem({ ...custom, wires: [...custom.wires], ranges: { ...custom.ranges, blue: { min: 1, max: 1 } } }, '25_50')).toMatch(
      /blue/,
    )
    expect(specProblem({ ...custom, wires: ['random', 'grey', 'grey', 'grey'], colours: [] }, '25_50')).not.toBeNull()
    expect(specProblem({ ...custom, wires: [...custom.wires], timeS: 61 }, '25_50')).not.toBeNull()
  })
})

describe('the presets deal a fixed mix of colours', () => {
  const mix = (preset: 'easy' | 'normal' | 'hard', seed: number) => {
    const wires = deal(PRESETS[preset], '25_50', seededRng(seed))
    return { wires, count: (c: string) => wires.filter(w => w.colour === c).length }
  }

  it('Normal: exactly 3 blue and 3 grey, in whatever order', () => {
    const orders = new Set<string>()
    for (let seed = 1; seed <= 40; seed++) {
      const { wires, count } = mix('normal', seed)
      expect([count('blue'), count('grey')]).toEqual([3, 3])
      orders.add(wires.map(w => w.colour).join())
    }
    expect(orders.size).toBeGreaterThan(1)
  })

  it('Hard: 3 grey, 2 blue, 2 yellow, the last wire yellow', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { wires, count } = mix('hard', seed)
      expect([count('grey'), count('blue'), count('yellow')]).toEqual([3, 2, 2])
      expect(wires.at(-1)?.colour).toBe('yellow')
    }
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

  it('Easy stays five grey wires', () => expect(mix('easy', 1).count('grey')).toBe(5))
})
