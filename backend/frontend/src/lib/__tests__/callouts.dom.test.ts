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

describe('calloutFor', () => {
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

  it('plays nothing when the 180 animation is turned off', () => {
    const h = start(two, false)
    h.push(three)
    flushSync()
    expect(shown()).toBeNull()
  })
})
