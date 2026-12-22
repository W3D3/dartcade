import { describe, expect, it } from 'vitest'
import { countdown, endedKey, limitPills, resultLine, stepsLine } from './sets'

const hit = (targets: string[], o: object = {}) => ({
  type: 'hit' as const,
  targets,
  hits: 1,
  inARow: false,
  order: 'in_order' as const,
  ...o,
})
const mission = (steps: unknown[], o: object = {}) =>
  ({
    name: 'M',
    description: '',
    difficulty: 'easy',
    order: 'any',
    onFail: 'retry',
    pause: true,
    rankBy: 'time',
    steps,
    ...o,
  }) as Parameters<typeof limitPills>[0]

describe('mission set rows', () => {
  it('shows the order, a one-step dart window and the time limit', () => {
    expect(limitPills(mission([hit(['D20', 'D16', 'D8'], { within: 18 })]))).toEqual([
      { label: 'In order', tone: 'ice' },
      { label: '18 darts', tone: 'neutral' },
    ])
    expect(limitPills(mission([hit(['B'], { within: 24 }), hit(['T20'])], { timeLimit: 600 }))).toEqual([
      { label: 'Any order', tone: 'ice' },
      { label: '10 min', tone: 'clock' },
    ])
    expect(limitPills(mission([hit(['B'])]))).toEqual([])
  })

  it('reads the steps in a line and a clear as a result', () => {
    expect(stepsLine(mission([hit(['B'], { hits: 5 }), { type: 'checkout', start: 170, maxDarts: 9, finish: 'double' }]))).toContain(' → ')
    expect(resultLine({ at: '', timeMs: 72_000, darts: 14, xp: 30 })).toBe('Your result: 14 darts · 1:12')
  })

  it('counts a day down to the second and a week in days and hours', () => {
    const now = Date.parse('2026-11-21T14:17:50Z')
    expect(countdown({ period: 'daily', endsAt: '2026-11-22T00:00:00Z' }, now, true)).toBe('resets in 09:42:10')
    expect(countdown({ period: 'daily', endsAt: '2026-11-22T00:00:00Z' }, now, false)).toBe('09:42:10')
    expect(countdown({ period: 'weekly', endsAt: '2026-11-25T23:17:50Z' }, now, true)).toBe('resets Mon 00:00 · 4d 9h')
    expect(countdown({ period: 'weekly', endsAt: '2026-11-21T23:30:50Z' }, now, false)).toBe('9h 13m')
  })

  it('keys the ended periods, the same for the same ended period', () => {
    const sets = { daily: { endsAt: '2026-11-22T00:00:00Z' }, weekly: { endsAt: '2026-11-23T00:00:00Z' } }
    const before = Date.parse('2026-11-21T23:59:59Z')
    const after = Date.parse('2026-11-22T00:00:05Z')
    expect(endedKey(sets, before)).toBe('')
    expect(endedKey(sets, after)).toBe('2026-11-22T00:00:00Z')
    expect(endedKey(sets, after + 1000)).toBe(endedKey(sets, after))
  })
})
