import { describe, expect, it } from 'vitest'
import { dartOn, finishes, hits, initAttempt, isShanghai, marksOf, type Outcome, progressOf, visitEndOn } from './steps.js'
import { StepSchema, type Step } from './types.js'
import { dart } from '../../test/missionDarts.js'

/** Plays `labels` (a `|` ends the visit) at one attempt; the outcome of each input in order. */
function play(step: Step, labels: string): { outcomes: Outcome[]; progress: ReturnType<typeof progressOf> } {
  let run = initAttempt(step)
  const outcomes: Outcome[] = []
  for (const l of labels.split(' ').filter(Boolean)) {
    const r = l === '|' ? visitEndOn(step, run) : dartOn(step, run, dart(l))
    run = r.run
    outcomes.push(r.outcome)
  }
  return { outcomes, progress: progressOf(step, run) }
}

const step = (s: unknown): Step => StepSchema.parse(s)
const hitStep = (o: Partial<Extract<Step, { type: 'hit' }>>) =>
  step({ type: 'hit', targets: ['S20'], hits: 1, inARow: false, order: 'any', ...o })

describe('targets and marks', () => {
  it('reads a target by its ring', () => {
    expect(hits('20', dart('T20'))).toBe(true)
    expect(hits('S20', dart('S20'))).toBe(true)
    expect(hits('S20', dart('D20'))).toBe(false)
    expect(hits('T20', dart('T20'))).toBe(true)
    expect(hits('B', dart('B'))).toBe(true)
    expect(hits('B', dart('DB'))).toBe(true)
    expect(hits('DB', dart('B'))).toBe(false)
    expect(hits('20', dart('M'))).toBe(false)
  })

  it('counts a double as 2 marks, a treble as 3, the bulls as 1 and 2 on 25', () => {
    expect(marksOf(dart('D20'))).toEqual({ target: 20, marks: 2 })
    expect(marksOf(dart('T19'))).toEqual({ target: 19, marks: 3 })
    expect(marksOf(dart('B'))).toEqual({ target: 25, marks: 1 })
    expect(marksOf(dart('DB'))).toEqual({ target: 25, marks: 2 })
    expect(marksOf(dart('M'))).toBeNull()
  })

  it('finishes on a double (the inner bull too), master on a treble as well', () => {
    expect(finishes(dart('D20'), 'double')).toBe(true)
    expect(finishes(dart('DB'), 'double')).toBe(true)
    expect(finishes(dart('T20'), 'double')).toBe(false)
    expect(finishes(dart('T20'), 'master')).toBe(true)
    expect(finishes(dart('S1'), 'single')).toBe(true)
  })
})

describe('hit targets', () => {
  it('in a row: a dart that misses the target fails the attempt', () => {
    const s = hitStep({ hits: 3, inARow: true })
    expect(play(s, 'S20 S20 S1').outcomes).toEqual(['go', 'go', 'fail'])
    expect(play(s, 'S20 S20 S20').outcomes.at(-1)).toBe('done')
  })

  it('any: a miss in between changes nothing', () => {
    const s = hitStep({ hits: 2 })
    const r = play(s, 'S20 M S1 S20')
    expect(r.outcomes).toEqual(['go', 'go', 'go', 'done'])
  })

  it('in this order: only the next target counts, a wrong dart does not reset', () => {
    const s = hitStep({ targets: ['D11', 'B', 'D6'], order: 'in_order', within: 9 })
    const r = play(s, 'B D11 D6 DB D6')
    expect(r.outcomes).toEqual(['go', 'go', 'go', 'go', 'done'])
  })

  it('any order: each target needs its own hits', () => {
    const s = hitStep({ targets: ['S20', 'D20', 'T20'], within: 'visit' })
    expect(play(s, 'T20 S20 D20').outcomes.at(-1)).toBe('done')
    expect(play(s, 'T20 T20 S20').progress).toEqual({ value: 2, of: 3 })
  })

  it('within N darts: fails once the darts are used up', () => {
    const s = hitStep({ hits: 2, within: 3 })
    expect(play(s, 'S20 M M').outcomes).toEqual(['go', 'go', 'fail'])
    expect(play(s, 'S20 M S20').outcomes.at(-1)).toBe('done')
  })

  it('one visit: the visit ending before the targets are hit fails', () => {
    const s = hitStep({ targets: ['S20', 'D20'], within: 'visit' })
    expect(play(s, 'S20 M M |').outcomes.at(-1)).toBe('fail')
  })

  it('refuses a window shorter than the hits it needs', () => {
    expect(StepSchema.safeParse({ type: 'hit', targets: ['S20'], hits: 4, inARow: false, order: 'any', within: 'visit' }).success).toBe(
      false,
    )
    expect(StepSchema.safeParse({ type: 'hit', targets: ['X20'], hits: 1, inARow: false, order: 'any' }).success).toBe(false)
  })
})

describe('marks', () => {
  const s = (o: object) => step({ type: 'marks', targets: [20], marks: 5, per: 'total', within: 4, ...o })

  it('counts doubles and trebles within the darts', () => {
    expect(play(s({}), 'T20 D20').outcomes).toEqual(['go', 'done'])
    expect(play(s({}), 'S20 S20 S20 S1').outcomes).toEqual(['go', 'go', 'go', 'fail'])
  })

  it('each: every target needs its marks; the bulls mark 25', () => {
    const close = s({ targets: [19, 25], marks: 3, per: 'each' })
    const r = play(close, 'T19 B DB')
    expect(r.outcomes).toEqual(['go', 'go', 'done'])
  })

  it('total: marks add up across the targets', () => {
    expect(play(s({ targets: [19, 20], marks: 4 }), 'D19 D20').outcomes).toEqual(['go', 'done'])
  })

  it('refuses a target twice', () => {
    expect(StepSchema.safeParse({ type: 'marks', targets: [20, 20], marks: 3, per: 'each' }).success).toBe(false)
  })
})

describe('visits', () => {
  const s = (o: object) => step({ type: 'visits', compare: 'at_least', points: 41, visits: 2, inARow: true, ...o })

  it('in a row: a visit below the bar fails the attempt', () => {
    expect(play(s({}), 'T20 | S1 S1 S1 |').outcomes).toEqual(['go', 'go', 'go', 'go', 'go', 'fail'])
    expect(play(s({}), 'T20 | T19 |').outcomes.at(-1)).toBe('done')
  })

  it('any: a low visit does not count, the next good one does', () => {
    expect(play(s({ inARow: false }), 'T20 | S1 | T19 |').outcomes).toEqual(['go', 'go', 'go', 'go', 'go', 'done'])
  })

  it('at most, exactly and never', () => {
    expect(play(s({ compare: 'at_most', points: 26, visits: 1 }), 'S20 S6 |').outcomes.at(-1)).toBe('done')
    expect(play(s({ compare: 'exactly', points: 26, visits: 1 }), 'S20 S5 |').outcomes.at(-1)).toBe('fail')
    expect(play(s({ compare: 'not', points: 26, visits: 1 }), 'S20 S5 S1 S1 |').outcomes.at(-1)).toBe('done')
  })
})

describe('visits out of a window', () => {
  const s = (o: object) => step({ type: 'visits', compare: 'at_least', points: 41, visits: 2, inARow: false, outOf: 4, ...o })

  it('counts good visits spread over the window', () => {
    const r = play(s({}), 'S1 | T20 | S1 | T19 |')
    expect(r.outcomes.filter(o => o !== 'go')).toEqual(['done'])
    expect(r.progress).toEqual({ value: 2, of: 2, window: { played: 4, of: 4 } })
  })

  it('fails as soon as the good visits left cannot fit', () => {
    expect(play(s({}), 'S1 | S1 |').outcomes.at(-1)).toBe('go')
    expect(play(s({}), 'S1 | S1 | S1 |').outcomes.at(-1)).toBe('fail')
    expect(play(s({}), 'S1 | T20 | S1 | S1 |').outcomes.at(-1)).toBe('fail')
  })

  it('shows the visits played', () => {
    expect(play(s({}), 'T20 |').progress).toEqual({ value: 1, of: 2, window: { played: 1, of: 4 } })
  })

  it('1 of 1 is the plain one-visit step', () => {
    const plain = step({ type: 'visits', compare: 'at_least', points: 41, visits: 1, inARow: true })
    for (const visit of ['T20 |', 'S1 |']) expect(play(s({ visits: 1, outOf: 1 }), visit).outcomes).toEqual(play(plain, visit).outcomes)
  })

  it('needs a window at least as long as the visits asked for, and not in a row', () => {
    expect(StepSchema.safeParse({ type: 'visits', compare: 'at_least', points: 41, visits: 3, inARow: false, outOf: 2 }).success).toBe(
      false,
    )
    expect(StepSchema.safeParse({ type: 'visits', compare: 'at_least', points: 41, visits: 2, inARow: true, outOf: 4 }).success).toBe(false)
    expect(StepSchema.safeParse({ type: 'visits', compare: 'at_least', points: 41, visits: 2, inARow: false, outOf: 100 }).success).toBe(
      false,
    )
  })

  it('reads a stored step without a window as before', () => {
    expect(StepSchema.parse({ type: 'visits', compare: 'at_least', points: 41, visits: 5, inARow: true })).toEqual({
      type: 'visits',
      compare: 'at_least',
      points: 41,
      visits: 5,
      inARow: true,
    })
  })
})

describe('shanghai', () => {
  const s = (o: object) => step({ type: 'shanghai', number: 20, visits: 1, inARow: false, ...o })
  const orders = ['S20 D20 T20', 'S20 T20 D20', 'D20 S20 T20', 'D20 T20 S20', 'T20 S20 D20', 'T20 D20 S20']

  it.each(orders)('a single, a double and a treble in any order: %s', visit => {
    expect(isShanghai(20, visit.split(' ').map(dart))).toBe(true)
    expect(play(s({}), `${visit} |`).outcomes).toEqual(['go', 'go', 'go', 'done'])
  })

  it('needs all three rings of its own number', () => {
    expect(isShanghai(20, ['S20', 'D20'].map(dart))).toBe(false)
    expect(isShanghai(20, ['S20', 'D20', 'D20'].map(dart))).toBe(false)
    expect(isShanghai(20, ['S20', 'D20', 'T1'].map(dart))).toBe(false)
    expect(isShanghai(20, ['S19', 'D19', 'T19'].map(dart))).toBe(false)
    expect(isShanghai(20, ['S20', 'M', 'T20'].map(dart))).toBe(false)
  })

  it('any number: one number, all three rings', () => {
    expect(isShanghai('any', ['T7', 'S7', 'D7'].map(dart))).toBe(true)
    expect(isShanghai('any', ['S7', 'D8', 'T9'].map(dart))).toBe(false)
    expect(isShanghai('any', ['B', 'DB', 'S25'].map(dart))).toBe(false)
  })

  it('a visit of fewer than three darts is no Shanghai but uses up the window', () => {
    const r = play(s({ visits: 2, outOf: 3 }), 'S20 D20 | S20 D20 T20 |')
    expect(r.outcomes.at(-1)).toBe('go')
    expect(r.progress).toEqual({ value: 1, of: 2, window: { played: 2, of: 3 } })
  })

  it('2 of 5: hits spread over the window', () => {
    expect(play(s({ visits: 2, outOf: 5 }), 'S20 D20 T20 | M M M | T20 D20 S20 |').outcomes.at(-1)).toBe('done')
  })

  it('without a window it never fails, in a row it fails on a miss', () => {
    expect(play(s({}), 'M M M | M M M |').outcomes.at(-1)).toBe('go')
    expect(play(s({ inARow: true, visits: 2 }), 'S20 D20 T20 | M M M |').outcomes.at(-1)).toBe('fail')
  })

  it('takes 1–20 or any', () => {
    expect(StepSchema.safeParse({ type: 'shanghai', number: 25, visits: 1, inARow: false }).success).toBe(false)
    expect(StepSchema.safeParse({ type: 'shanghai', number: 'any', visits: 1, inARow: false }).success).toBe(true)
  })
})

describe('score', () => {
  it('needs the points within the darts', () => {
    const s = step({ type: 'score', points: 100, within: 3 })
    expect(play(s, 'T20 D20').outcomes).toEqual(['go', 'done'])
    expect(play(s, 'T20 S20 S19').outcomes.at(-1)).toBe('fail')
    expect(StepSchema.safeParse({ type: 'score', points: 181, within: 3 }).success).toBe(false)
  })
})

describe('average', () => {
  it('judges the 3-dart average once the visits are in', () => {
    const s = step({ type: 'average', average: 60, visits: 2 })
    const r = play(s, 'T20 S20 M | S20 S20 S20 |')
    expect(r.outcomes.at(-1)).toBe('done')
    expect(r.progress.average).toBe(70)
    expect(play(s, 'S20 S20 S1 | S20 S1 S1 |').outcomes.at(-1)).toBe('fail')
  })
})

describe('checkout', () => {
  const s = step({ type: 'checkout', start: 40, maxDarts: 3, finish: 'double' })

  it('checks out on a double', () => {
    expect(play(s, 'S20 D10').outcomes).toEqual(['go', 'done'])
  })

  it('a bust fails the attempt: below 0, 1 left or 0 not on a double', () => {
    expect(play(s, 'T20').outcomes).toEqual(['fail'])
    expect(play(s, 'S39').outcomes).toEqual(['fail'])
    expect(play(s, 'S20 S20').outcomes).toEqual(['go', 'fail'])
  })

  it('fails when the darts run out', () => {
    expect(play(s, 'S1 S1 S1').outcomes).toEqual(['go', 'go', 'fail'])
  })

  it('master out finishes on a treble', () => {
    const m = step({ type: 'checkout', start: 60, maxDarts: 3, finish: 'master' })
    expect(play(m, 'T20').outcomes).toEqual(['done'])
  })
})

describe('fast leg', () => {
  const s = step({ type: 'leg', start: 301, within: 12, finish: 'double' })

  it('a bust ends the visit and goes back to the score the visit started with', () => {
    const r = play(s, 'T20 T20 T20 | T20 T20')
    expect(r.outcomes).toEqual(['go', 'go', 'go', 'go', 'go', 'visit_over'])
    expect(r.progress.left).toBe(121)
  })

  it('wins within the darts, fails past them', () => {
    expect(play(s, 'T20 T20 T20 | T20 S1 D20 | D10').outcomes.at(-1)).toBe('done')
    expect(play(step({ type: 'leg', start: 301, within: 6, finish: 'double' }), 'T20 T20 T20 | T20 S1 S20').outcomes.at(-1)).toBe('fail')
  })

  it('refuses a dart count nobody can win in', () => {
    expect(StepSchema.safeParse({ type: 'leg', start: 501, within: 8, finish: 'double' }).success).toBe(false)
  })
})
