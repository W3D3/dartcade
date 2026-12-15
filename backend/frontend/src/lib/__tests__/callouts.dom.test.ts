import { describe, it, expect, afterEach, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { calloutFor } from '../callouts'
import { parseSnapshot, type Snapshot } from '../ws'
import type { X01Game } from '../api/game-ws'
import fixture from './fixtures/x01-snapshot.json'
import CalloutHarness from './fixtures/CalloutHarness.svelte'

const base = parseSnapshot(fixture)!
if (base.gameId !== 'x01') throw new Error('fixture is X01')
const t20 = base.game.currentVisitDarts[0]
const x01 = (g: Partial<X01Game>, s: Partial<Snapshot> = {}): Snapshot => ({ ...base, ...s, game: { ...base.game, ...g } }) as Snapshot

// Alice's second 180: two T20s in, then the third
const two = x01({ scores: [381, 501], currentVisitDarts: [t20, t20], totalDarts: [2, 0], count180: [1, 0] })
const three = x01({ scores: [321, 501], currentVisitDarts: [t20, t20, t20], totalDarts: [3, 0], count180: [1, 0] })
const takeout = x01({ scores: [321, 501], currentPlayer: 1, currentVisitDarts: [], totalVisits: [1, 0], count180: [2, 0] })

// Alice checks out 81 (T19, D12) for the third leg at 1 – 1; first to 3, so not the match
const d = (name: string, number: number, multiplier: 1 | 2 | 3) =>
  ({
    segment: { name, number, bed: multiplier === 2 ? 'Double' : multiplier === 3 ? 'Triple' : 'Single', multiplier },
    score: number * multiplier,
  }) as typeof t20
const leg = (legs: number[], darts: X01Game['currentVisitDarts'], score: number, locked: boolean) =>
  x01({
    legs,
    scores: [score, 140],
    visitStartScores: [81, 140],
    currentVisitDarts: darts,
    visitLocked: locked,
    totalDarts: [12 + darts.length, 12],
    legVisits: [
      { seat: 0, scored: 100, left: 401, bust: false, darts: 3 },
      { seat: 1, scored: 60, left: 441, bust: false, darts: 3 },
      { seat: 0, scored: 140, left: 261, bust: false, darts: 3 },
      { seat: 0, scored: 180, left: 81, bust: false, darts: 3 },
    ],
    pointsScored: [420, 361],
    dartsThrown: [13, 12],
    count180: [1, 0],
  })
const t19 = d('T19', 19, 3)
const d12 = d('D12', 12, 2)

describe('calloutFor', () => {
  it('calls game shot and the leg on the checkout dart, with the route, the darts and the legs', () => {
    expect(calloutFor(leg([1, 1], [t19], 24, false), leg([1, 1], [t19, d12], 0, true))).toEqual({
      kind: 'leg',
      name: 'Alice',
      leg: 3,
      checkout: 81,
      route: ['T19', 'D12'],
      darts: 11,
      score: '2 – 1',
      won: 2,
      firstTo: 3,
    })
  })

  it('calls game shot and the match on the dart that wins it, with the winner’s numbers', () => {
    expect(calloutFor(leg([2, 1], [t19], 24, false), leg([2, 1], [t19, d12], 0, true))).toEqual({
      kind: 'match',
      name: 'Alice',
      vs: ['Bob'],
      score: '3 – 1',
      stats: [
        { label: 'Avg', value: '100.2' },
        { label: 'Checkout', value: '81' },
        { label: '180s', value: '1' },
      ],
    })
  })

  it('calls the 180 when its third dart lands, with the thrower, which 180 it is and the scores', () => {
    expect(calloutFor(two, three)).toEqual({ kind: 'max', name: 'Alice', nth: 2, from: 501, to: 321 })
  })

  it('plays nothing for a stale step: the first snapshot, another game, the takeout, a correction after the visit', () => {
    expect(calloutFor(null, three)).toBeNull()
    // A reconnect that missed the second dart
    const one = x01({ scores: [441, 501], currentVisitDarts: [t20], totalDarts: [1, 0], count180: [1, 0] })
    expect(calloutFor(one, three)).toBeNull()
    expect(calloutFor({ ...two, sessionId: 'other' }, three)).toBeNull()
    expect(calloutFor(three, takeout)).toBeNull()
    expect(calloutFor(three, three)).toBeNull()
  })

  it('plays nothing for any other visit', () => {
    expect(calloutFor(two, x01({ ...three.game, scores: [361, 501] } as X01Game))).toBeNull()
  })
})

describe('CalloutLayer', () => {
  let app: ReturnType<typeof mount> | undefined
  afterEach(() => {
    if (app) void unmount(app)
    app = undefined
    document.body.innerHTML = ''
    vi.useRealTimers()
  })
  const start = (first: Snapshot, callout180 = true) => {
    app = mount(CalloutHarness, { target: document.body, props: { first, callout180 } }) as { push(s: Snapshot): void }
    flushSync()
    return app as { push(s: Snapshot): void }
  }
  const shown = () => document.querySelector('[data-callout]')

  it('does not play for the snapshot a page opens on, even when it shows a 180', () => {
    start(three)
    expect(shown()).toBeNull()
  })

  it('plays once for a fresh 180, then ends on its own', () => {
    vi.useFakeTimers()
    const h = start(two)
    h.push(three)
    flushSync()
    expect(shown()?.getAttribute('data-callout')).toBe('max')
    expect(shown()?.textContent).toContain('2nd 180 this match')
    h.push(takeout)
    flushSync()
    vi.advanceTimersByTime(4600)
    flushSync()
    expect(shown()).toBeNull()
  })

  it('a tap on it ends it (the layer takes the tap, so the keypad below never gets it)', () => {
    const h = start(two)
    h.push(three)
    flushSync()
    ;(shown() as HTMLElement).click()
    flushSync()
    expect(shown()).toBeNull()
  })

  it('a later callout replaces the one playing: one overlay at a time', () => {
    const h = start(two)
    h.push(three)
    flushSync()
    h.push(leg([1, 1], [t19], 24, false))
    flushSync()
    h.push(leg([1, 1], [t19, d12], 0, true))
    flushSync()
    expect(document.querySelectorAll('[data-callout]')).toHaveLength(1)
    expect(shown()?.getAttribute('data-callout')).toBe('leg')
    expect(shown()?.textContent).toContain('checks out')
  })

  it('plays nothing when the 180 animation is turned off', () => {
    const h = start(two, false)
    h.push(three)
    flushSync()
    expect(shown()).toBeNull()
  })
})
