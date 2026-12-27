import { describe, expect, it } from 'vitest'
import type { Snapshot } from '../schema/game-ws.js'
import { eventsFor } from './events.js'

type G = Record<string, unknown>
const snap = (gameId: string, game: G, top: G = {}): Snapshot =>
  ({
    sessionId: 's1',
    gameId,
    status: 'active',
    players: [{ name: 'Lena' }, { name: 'Max' }],
    results: null,
    ...top,
    game,
  }) as unknown as Snapshot

const dart = (number: number, multiplier: number) => ({
  segment: { name: '', number, bed: 'Single', multiplier },
  score: number * (number >= 25 ? 1 : multiplier),
})
const T20 = dart(20, 3)

const x01 = (g: G = {}, top: G = {}) =>
  snap(
    'x01',
    {
      phase: 'game',
      currentPlayer: 0,
      winner: null,
      scores: [501, 501],
      visitStartScores: [501, 501],
      bustThisVisit: false,
      visitLocked: false,
      currentVisitDarts: [],
      totalVisits: [0, 0],
      legs: [0, 0],
      firstTo: 2,
      ...g,
    },
    top,
  )

const kinds = (before: Snapshot | null, after: Snapshot) => eventsFor(before, after).map(e => e.kind)

describe('eventsFor', () => {
  it('starts a fresh game, and not one rebuilt with darts on it', () => {
    expect(eventsFor(null, x01())).toEqual([{ kind: 'game.started', seat: null, data: { players: ['Lena', 'Max'] } }])
    expect(eventsFor(null, x01({ totalVisits: [3, 2] }))).toEqual([])
  })

  it('reads each dart once, with its ring', () => {
    const [e] = eventsFor(x01(), x01({ currentVisitDarts: [T20], scores: [441, 501] }))
    expect(e).toEqual({
      kind: 'dart.thrown',
      seat: 0,
      data: { dart: 1, segment: 'T20', number: 20, multiplier: 3, ring: 'treble', score: 60 },
    })
    // A correction swaps a dart: no new dart
    expect(kinds(x01({ currentVisitDarts: [T20] }), x01({ currentVisitDarts: [dart(1, 1)] }))).toEqual([])
  })

  it('adds a bull event for 25 and 50', () => {
    expect(eventsFor(x01(), x01({ currentVisitDarts: [dart(50, 2)] })).map(e => [e.kind, e.data])).toEqual([
      ['dart.thrown', { dart: 1, segment: 'DB', number: 50, multiplier: 2, ring: 'double-bull', score: 50 }],
      ['dart.bull', { dart: 1, segment: 'DB', number: 50, multiplier: 2, ring: 'double-bull', score: 50, double: true }],
    ])
  })

  it('finishes a 180 visit on its third dart with the 180 and ton events', () => {
    const before = x01({ currentVisitDarts: [T20, T20], scores: [381, 501] })
    const after = x01({ currentVisitDarts: [T20, T20, T20], scores: [321, 501] })
    const events = eventsFor(before, after)
    expect(events.map(e => e.kind)).toEqual(['dart.thrown', 'visit.finished', 'visit.180', 'visit.ton'])
    expect(events[1].data).toEqual({ score: 180, darts: ['T20', 'T20', 'T20'], bust: false })
  })

  it('reads a 140 as a ton and not a 180', () => {
    const before = x01({ currentVisitDarts: [T20, T20], scores: [381, 501] })
    const after = x01({ currentVisitDarts: [T20, T20, dart(20, 1)], scores: [361, 501] })
    expect(kinds(before, after)).toEqual(['dart.thrown', 'visit.finished', 'visit.ton'])
  })

  it('reads a bust as a bust and a visit of 0', () => {
    const before = x01({ currentVisitDarts: [T20], scores: [20, 501], visitStartScores: [80, 501] })
    const after = x01({
      currentVisitDarts: [T20, T20],
      scores: [80, 501],
      visitStartScores: [80, 501],
      bustThisVisit: true,
      visitLocked: true,
    })
    expect(eventsFor(before, after).slice(1)).toEqual([
      { kind: 'bust', seat: 0, data: { score: 0, darts: ['T20', 'T20'], bust: true } },
      { kind: 'visit.finished', seat: 0, data: { score: 0, darts: ['T20', 'T20'], bust: true } },
    ])
  })

  it('reads a checkout with its value and leg', () => {
    const D20 = dart(20, 2)
    const before = x01({ currentVisitDarts: [T20], scores: [40, 501], visitStartScores: [100, 501] })
    const after = x01({ currentVisitDarts: [T20, D20], scores: [0, 501], visitStartScores: [100, 501], visitLocked: true })
    const co = eventsFor(before, after).find(e => e.kind === 'checkout')
    expect(co).toEqual({ kind: 'checkout', seat: 0, data: { score: 100, darts: ['T20', 'D20'], bust: false, leg: 1, match: false } })
  })

  it('wins a leg, then the next player is up', () => {
    const before = x01({ currentVisitDarts: [T20], scores: [0, 501], visitLocked: true })
    const after = x01({ currentPlayer: 1, legs: [1, 0], totalVisits: [1, 0], scores: [501, 501] })
    expect(eventsFor(before, after)).toEqual([
      { kind: 'leg.won', seat: 0, data: { leg: 1 } },
      { kind: 'turn', seat: 1, data: {} },
    ])
  })

  it('wins no leg in a team mode without legs (Soccer counts goals)', () => {
    const g = (goals: number) =>
      snap('soccer', {
        currentPlayer: 0,
        winner: null,
        currentVisitDarts: [],
        totalVisits: [0, 0],
        teams: [
          { seats: [0], goals },
          { seats: [1], goals: 0 },
        ],
      })
    expect(eventsFor(g(0), g(1)).filter(e => e.kind === 'leg.won')).toEqual([])
  })

  it('finishes a visit of another mode at the takeout of a short one', () => {
    const g = (o: G) => snap('cricket', { currentPlayer: 0, winner: null, currentVisitDarts: [], totalVisits: [0, 0], ...o })
    expect(eventsFor(g({ currentVisitDarts: [T20] }), g({ currentPlayer: 1, totalVisits: [1, 0] }))[0]).toEqual({
      kind: 'visit.finished',
      seat: 0,
      data: { score: 60, darts: ['T20'], bust: false },
    })
  })

  it('finishes a minigolf hole for the last ball holed with it', () => {
    const golf = (o: G) =>
      snap('minigolf', { currentPlayer: 0, winner: null, currentVisitDarts: [], totalVisits: [0, 0], pars: [3, 4], ...o })
    const before = golf({
      holeIdx: 0,
      balls: [
        { status: 'holed', strokes: 3 },
        { status: 'playing', strokes: 1 },
      ],
      lastHole: null,
    })
    const after = golf({
      holeIdx: 1,
      balls: [
        { status: 'playing', strokes: 0 },
        { status: 'playing', strokes: 0 },
      ],
      lastHole: { index: 0, scores: [3, 2] },
    })
    expect(eventsFor(before, after).filter(e => e.kind === 'golf.hole')).toEqual([
      { kind: 'golf.hole', seat: 1, data: { hole: 1, strokes: 2, par: 3, toPar: -1, result: 'birdie' } },
    ])
  })

  it('ends with the winner and places, or as aborted', () => {
    const done = x01(
      { winner: 1 },
      {
        status: 'finished',
        results: [
          { placement: 2, forfeited: false },
          { placement: 1, forfeited: false },
        ],
      },
    )
    expect(eventsFor(x01(), done)).toEqual([
      {
        kind: 'game.finished',
        seat: 1,
        data: {
          winner: 'Max',
          places: [
            { name: 'Lena', place: 2 },
            { name: 'Max', place: 1 },
          ],
        },
      },
    ])
    expect(kinds(x01(), x01({}, { status: 'aborted' }))).toEqual(['game.aborted'])
  })

  it('sees nothing in the bull off and nothing when nothing changed', () => {
    const bull = x01({ phase: 'bulloff' })
    expect(kinds(bull, x01({ phase: 'bulloff', currentVisitDarts: [dart(50, 2)] }))).toEqual([])
    expect(kinds(x01(), x01())).toEqual([])
  })
})
