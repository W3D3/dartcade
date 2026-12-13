import { describe, it, expect } from 'vitest'
import { aimById } from '$shared/coach/aims.js'
import { x01Slots, atcSlots, boardCheckoutTargets, cricketSlots, missionSlots } from '../dartSlots.js'

const d = (name: string, score: number) => ({ segment: { name }, score })
const base = { inMode: 'straight' as const, outMode: 'double' as const, opened: true, bust: false, suggest: true }

describe('x01Slots', () => {
  it('shows thrown darts and suggests the checkout in the empty slots', () => {
    const s = x01Slots({ ...base, darts: [d('T20', 60)], remaining: 81 })
    expect(s.map(x => [x.kind, x.label, x.points, x.foot])).toEqual([
      ['thrown', 'T20', '60', ''],
      ['suggested-next', 'T19', '', 'leaves 24'],
      ['suggested-later', 'D12', '', 'to win the leg'],
    ])
    expect(s[0].aria).toBe('Dart 1: T20, 60 points')
    expect(s[1].aria).toBe('Dart 2: suggested T19, leaves 24')
  })

  it('one-dart finish says game shot and leaves the last slot empty', () => {
    const s = x01Slots({ ...base, darts: [d('T20', 60)], remaining: 40 })
    expect(s.map(x => [x.kind, x.label, x.foot])).toEqual([
      ['thrown', 'T20', ''],
      ['suggested-next', 'D20', 'Game shot'],
      ['empty-later', '', ''],
    ])
  })

  it('tips a setup dart in place of a finish route when none fits the darts left', () => {
    const setup = (left: number, darts: number) => (left === 47 && darts === 1 ? { aim: aimById('SO7')!, label: 'S7', leaves: 40 } : null)
    const s = x01Slots({ ...base, darts: [d('T20', 60), d('T20', 60)], remaining: 47, setup })
    expect(s.map(x => [x.kind, x.label, x.foot])).toEqual([
      ['thrown', 'T20', ''],
      ['thrown', 'T20', ''],
      ['suggested-next', 'S7', 'Setup · leaves 40'],
    ])
    expect(s[2].aria).toBe('Dart 3: suggested S7, Setup · leaves 40')
  })

  it('tips a setup dart in straight out too: the setup is asked for whatever the out mode', () => {
    const setup = (left: number, darts: number) => (left === 100 && darts === 1 ? { label: 'T20', leaves: 80 } : null)
    const s = x01Slots({ ...base, outMode: 'straight', darts: [d('T20', 60), d('T20', 60)], remaining: 100, setup })
    expect(s[2]).toMatchObject({ kind: 'suggested-next', label: 'T20', foot: 'Setup · leaves 80' })
  })

  it("a practice try's last dart gets no setup: no visit follows it (121, Catch 40)", () => {
    const setup = () => ({ label: 'T14', leaves: 32 })
    const lastDart = { ...base, darts: [d('S1', 1), d('S1', 1)], remaining: 74, setup }
    expect(x01Slots({ ...lastDart, dartsAfterVisit: 3 })[2]).toMatchObject({ label: 'T14', foot: 'Setup · leaves 32' })
    expect(x01Slots({ ...lastDart, dartsAfterVisit: 0 })[2].kind).toBe('empty-next')
    // With darts still to come in this visit, the setup leads to them
    expect(x01Slots({ ...lastDart, darts: [d('S1', 1)], remaining: 99, dartsAfterVisit: 0 })[1]).toMatchObject({ label: 'T14' })
  })

  it('keeps the finish route when there is one, and shows no setup when suggestions are off', () => {
    const setup = () => ({ aim: aimById('SO7')!, label: 'S7', leaves: 40 })
    expect(x01Slots({ ...base, darts: [d('T20', 60)], remaining: 40, setup })[1].foot).toBe('Game shot')
    expect(x01Slots({ ...base, suggest: false, darts: [d('T20', 60), d('T20', 60)], remaining: 47, setup })[2].kind).toBe('empty-next')
  })

  it('a zero-point dart is a miss', () => {
    const s = x01Slots({ ...base, darts: [d('Miss', 0)], remaining: 301 })
    expect(s[0]).toMatchObject({ kind: 'miss', label: 'Miss', points: '0', aria: 'Dart 1: Miss, no hit' })
  })

  it('no suggestion above 170: next and empty slots', () => {
    const s = x01Slots({ ...base, darts: [], remaining: 301 })
    expect(s.map(x => [x.kind, x.aria])).toEqual([
      ['empty-next', 'Dart 1: next'],
      ['empty-later', 'Dart 2: not thrown'],
      ['empty-later', 'Dart 3: not thrown'],
    ])
  })

  it('no suggestions when turned off', () => {
    expect(x01Slots({ ...base, suggest: false, darts: [], remaining: 40 })[0].kind).toBe('empty-next')
  })

  it('before opening under double in: a route that opens on a double, else nothing (no setup tip)', () => {
    const notOpened = { ...base, inMode: 'double' as const, opened: false, setup: () => ({ label: 'T20', leaves: 50 }) }
    expect(x01Slots({ ...notOpened, darts: [], remaining: 101 }).filter(s => s.kind.startsWith('suggested'))).toHaveLength(3)
    expect(x01Slots({ ...notOpened, darts: [], remaining: 40 })[0]).toMatchObject({
      kind: 'suggested-next',
      label: 'D20',
      foot: 'Game shot',
    })
    expect(x01Slots({ ...notOpened, darts: [], remaining: 170 })[0].kind).toBe('empty-next')
  })

  it('leaves the rest of a bust visit as plain empty slots, with no Bust label', () => {
    const s = x01Slots({ ...base, bust: true, darts: [d('T20', 60)], remaining: 40 })
    expect(s.map(x => [x.kind, x.label, x.foot])).toEqual([
      ['thrown', 'T20', ''],
      ['empty-later', '', ''],
      ['empty-later', '', ''],
    ])
    expect(s[1].aria).toBe('Dart 2: bust')
  })

  it('never shows more than three slots', () => {
    expect(x01Slots({ ...base, darts: [d('S1', 1), d('S1', 1), d('S1', 1), d('S1', 1)], remaining: 97 })).toHaveLength(3)
  })

  it('a finishFoot replaces the last suggestion foot', () => {
    const s = x01Slots({ ...base, darts: [], remaining: 24, finishFoot: 'checks out' })
    expect(s[0]).toMatchObject({ kind: 'suggested-next', label: 'D12', foot: 'checks out' })
  })
})

describe('atcSlots', () => {
  it('marks hits +1, misses 0, and suggests the target next', () => {
    const s = atcSlots({ darts: [d('S13', 13), d('S11', 11)], hits: [true, false], target: '14' })
    expect(s.map(x => [x.kind, x.label, x.points, x.foot])).toEqual([
      ['thrown', 'S13', '+1', ''],
      ['miss', 'S11', '0', ''],
      ['suggested-next', '14', '', 'your target'],
    ])
    expect(s[1].aria).toBe('Dart 2: S11, no hit')
  })

  it('no suggestion without a target', () => {
    expect(atcSlots({ darts: [], hits: [], target: null })[0].kind).toBe('empty-next')
  })

  it('a triple advances three when the multiplier advances', () => {
    const s = atcSlots({
      darts: [{ segment: { name: 'T13', number: 13, multiplier: 3 }, score: 39 }],
      hits: [true],
      target: '16',
      multiplierAdvances: true,
    })
    expect(s[0].points).toBe('+3')
  })
  it('shows how far the game moved each hit: a triple on 19 stops on the bull', () => {
    const asc = [...Array.from({ length: 20 }, (_, i) => i + 1), 21]
    const T = (n: number) => ({ segment: { name: `T${n}`, number: n, multiplier: 3 }, score: 3 * n })
    const s = atcSlots({
      darts: [T(16), T(19)],
      hits: [true, true],
      target: '25',
      multiplierAdvances: true,
      walk: { sequence: asc, start: 15 },
    })
    expect(s.map(x => x.points)).toEqual(['+3', '+2', ''])
  })

  it('a bull always advances one', () => {
    const s = atcSlots({
      darts: [{ segment: { name: 'Bull', number: 50, multiplier: 1 }, score: 50 }],
      hits: [true],
      target: '✓',
      multiplierAdvances: true,
    })
    expect(s[0].points).toBe('+1')
  })
})

describe('boardCheckoutTargets', () => {
  it("is X01's next suggested dart", () => {
    const s = x01Slots({ ...base, darts: [], remaining: 40 })
    expect(boardCheckoutTargets(s, true)).toEqual(['D20'])
  })

  it("is empty in ATC: the target slot isn't a checkout", () => {
    const s = atcSlots({ darts: [], hits: [], target: '17' })
    expect(boardCheckoutTargets(s, false)).toEqual([])
  })
})

describe('cricketSlots', () => {
  const targets = [20, 19, 18, 17, 16, 15, 25]
  const dart = (name: string, number: number, multiplier: number) => ({ segment: { name, number, multiplier } })
  const slots = (darts: ReturnType<typeof dart>[], effects: { marks: number; points: number }[]) =>
    cricketSlots({ darts, effects, targets, locked: false })

  it('says marks for a dart that opened, points for one that only scored, both for one that did both', () => {
    const s = slots(
      [dart('T19', 19, 3), dart('S20', 20, 1), dart('T20', 20, 3)],
      [
        { marks: 3, points: 0 },
        { marks: 0, points: 20 },
        { marks: 1, points: 40 },
      ],
    )
    expect(s.map(x => [x.kind, x.points, x.struck])).toEqual([
      ['thrown', '3 marks', undefined],
      ['thrown', '+20', undefined],
      ['thrown', '1 mark +40', undefined],
    ])
    expect(s[1].aria).toBe('Dart 2: S20, +20')
  })
  it('crosses out a dart on a number every team has closed: no hit, no marks', () => {
    const [dead, miss] = slots(
      [dart('T20', 20, 3), dart('Miss', 0, 0)],
      [
        { marks: 0, points: 0 },
        { marks: 0, points: 0 },
      ],
    )
    expect(dead).toMatchObject({ kind: 'miss', label: 'T20', points: 'Closed', struck: true })
    expect(dead.aria).toBe('Dart 1: T20, number already closed, no mark')
    expect(miss).toMatchObject({ kind: 'miss', points: '0' })
    expect(miss.struck).toBeUndefined()
  })
  it('does not cross out a dart thrown after the leg was won: it has no effect, the number is not closed', () => {
    const s = cricketSlots({
      darts: [dart('T20', 20, 3), dart('T19', 19, 3)],
      effects: [{ marks: 3, points: 0 }],
      targets,
      locked: true,
    })
    expect(s[1]).toMatchObject({ kind: 'miss', label: 'T19', points: '0' })
    expect(s[1].struck).toBeUndefined()
    expect(s[1].aria).toBe('Dart 2: T19, did not count')
  })
})

describe('missionSlots', () => {
  it('each dart with what it did to the step, red when it ended the attempt, then the next dart', () => {
    const slots = missionSlots({
      darts: [d('S20', 20), d('S1', 1)],
      chips: [
        { gain: 1, outcome: 'go' },
        { gain: 0, outcome: 'fail' },
      ],
      locked: false,
    })
    expect(slots.map(s => [s.kind, s.label, s.points, s.alert ?? false])).toEqual([
      ['thrown', 'S20', '+1', false],
      ['thrown', 'S1', 'Reset', true],
      ['empty-next', '', '', false],
    ])
  })
  it('reads what each dart did to the step, never as points', () => {
    const slots = missionSlots({
      darts: [d('S20', 20), d('', 0), d('S5', 5)],
      chips: [
        { gain: 1, outcome: 'done' },
        { gain: 0, outcome: 'fail' },
        { gain: 0, outcome: 'go' },
      ],
      locked: false,
    })
    expect(slots.map(s => s.aria)).toEqual(['Dart 1: S20, completes the step', 'Dart 2: Miss, ends the attempt', 'Dart 3: S5, no progress'])
  })
  it('a dart that completed the step is Done; a locked visit has no next dart', () => {
    const slots = missionSlots({ darts: [d('Bull', 50)], chips: [{ gain: 0, outcome: 'done' }], locked: true })
    expect(slots.map(s => [s.kind, s.points])).toEqual([
      ['thrown', 'Done'],
      ['empty-later', ''],
      ['empty-later', ''],
    ])
  })
})
