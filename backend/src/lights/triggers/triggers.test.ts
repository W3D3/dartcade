import { describe, expect, it } from 'vitest'
import type { Snapshot } from '../../schema/game-ws.js'
import { triggersFor } from './index.js'

type G = Record<string, unknown>
const snap = (gameId: string, game: G): Snapshot => ({ gameId, game }) as unknown as Snapshot

const x01 = (g: G = {}) =>
  snap('x01', {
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
    firstTo: 1,
    ...g,
  })

describe('common triggers', () => {
  it('a new game lights the first seat', () => {
    expect(triggersFor(null, x01())).toEqual([{ kind: 'turn', seat: 0 }])
  })
  it('a seat change is a turn', () => {
    expect(triggersFor(x01(), x01({ currentPlayer: 1 }))).toEqual([{ kind: 'turn', seat: 1 }])
  })
  it('a non-x01 win is game.won and no turn', () => {
    const g = (winner: number | null) => snap('atc', { currentPlayer: 0, winner, targets: [1, 1], currentVisitHits: [false] })
    expect(triggersFor(g(null), g(0))).toEqual([{ kind: 'game.won', seat: 0 }])
  })
  it("x01's takeout that sets winner afterwards by a checkout has no game.won (already shown on the winning dart) and no turn", () => {
    const after = x01({ currentPlayer: 1, winner: 0, phase: 'finished', scores: [0, 501] })
    expect(triggersFor(x01({ currentPlayer: 0 }), after)).toEqual([])
  })
  it('the end of a bull off is bulloff.won for the first thrower, then their turn', () => {
    const b = x01({ phase: 'bulloff', currentPlayer: 1 })
    expect(triggersFor(b, x01({ currentPlayer: 1 }))).toEqual([
      { kind: 'bulloff.won', seat: 1 },
      { kind: 'turn', seat: 1 },
    ])
  })
  it('nothing changed, nothing fires (board presence pushes)', () => {
    expect(triggersFor(x01(), x01())).toEqual([])
  })
})

describe('x01', () => {
  const darts = (n: number) => Array.from({ length: n }, () => ({}))
  it('the third dart of a 180', () => {
    const before = x01({ currentVisitDarts: darts(2), scores: [381, 501] })
    const after = x01({ currentVisitDarts: darts(3), scores: [321, 501] })
    expect(triggersFor(before, after)).toEqual([{ kind: 'visit', seat: 0, total: 180 }])
  })
  it('a bust', () => {
    const before = x01({ currentVisitDarts: darts(1), scores: [30, 501], visitStartScores: [40, 501] })
    const after = x01({
      currentVisitDarts: darts(2),
      scores: [40, 501],
      visitStartScores: [40, 501],
      bustThisVisit: true,
      visitLocked: true,
    })
    expect(triggersFor(before, after)).toEqual([{ kind: 'bust', seat: 0 }])
  })
  it('a leg checkout that does not win the match', () => {
    const before = x01({ currentVisitDarts: darts(1), scores: [40, 501], visitStartScores: [40, 501], firstTo: 3 })
    const after = x01({ currentVisitDarts: darts(2), scores: [0, 501], visitStartScores: [40, 501], visitLocked: true, firstTo: 3 })
    expect(triggersFor(before, after)).toEqual([{ kind: 'checkout', seat: 0 }])
  })
  it('a match-winning checkout dart is game.won, not checkout (the takeout afterwards fires nothing more)', () => {
    const before = x01({ currentVisitDarts: darts(1), scores: [40, 501], visitStartScores: [40, 501] })
    const after = x01({ currentVisitDarts: darts(2), scores: [0, 501], visitStartScores: [40, 501], visitLocked: true })
    expect(triggersFor(before, after)).toEqual([{ kind: 'game.won', seat: 0 }])
  })
  it("a team game's match-winning checkout uses the team's legs, not the per-seat count", () => {
    const g = (overrides: G) =>
      x01({
        legs: [0, 0, 0, 0],
        firstTo: 3,
        teams: [
          { id: 'A', name: 'Team A', seats: [0, 2], score: 0, legs: 2 },
          { id: 'B', name: 'Team B', seats: [1, 3], score: 0, legs: 0 },
        ],
        ...overrides,
      })
    const before = g({ currentVisitDarts: darts(1), scores: [40, 501, 501, 501], visitStartScores: [40, 501, 501, 501] })
    const after = g({
      currentVisitDarts: darts(2),
      scores: [0, 501, 501, 501],
      visitStartScores: [40, 501, 501, 501],
      visitLocked: true,
    })
    expect(triggersFor(before, after)).toEqual([{ kind: 'game.won', seat: 0 }])
  })
  it('committing an already-over visit fires nothing more (the turn is the next seat)', () => {
    const before = x01({ currentVisitDarts: darts(3), scores: [321, 501] })
    const after = x01({ currentPlayer: 1, currentVisitDarts: [], scores: [321, 501], totalVisits: [1, 0] })
    expect(triggersFor(before, after)).toEqual([{ kind: 'turn', seat: 1 }])
  })
  it('an early takeout commits the visit with its total', () => {
    const before = x01({ currentVisitDarts: darts(2), scores: [401, 501] })
    const after = x01({
      currentPlayer: 1,
      currentVisitDarts: [],
      scores: [401, 501],
      visitStartScores: [401, 501],
      totalVisits: [1, 0],
    })
    expect(triggersFor(before, after)).toEqual([
      { kind: 'visit', seat: 0, total: 100 },
      { kind: 'turn', seat: 1 },
    ])
  })
  it('a round-limit win (no checkout) still yields game.won', () => {
    const before = x01({ currentVisitDarts: darts(2), scores: [310, 350], visitStartScores: [320, 350] })
    const after = x01({
      currentPlayer: 1,
      currentVisitDarts: [],
      scores: [310, 350],
      visitStartScores: [320, 350],
      totalVisits: [1, 0],
      winner: 0,
      phase: 'finished',
    })
    expect(triggersFor(before, after)).toEqual([
      { kind: 'visit', seat: 0, total: 10 },
      { kind: 'game.won', seat: 0 },
    ])
  })
  it('a correction to a visit that was already over does not flash again', () => {
    const before = x01({ currentVisitDarts: darts(3), scores: [321, 501] })
    const after = x01({ currentVisitDarts: darts(3), scores: [341, 501] })
    expect(triggersFor(before, after)).toEqual([])
  })
  it('a reopened visit committed again does not flash again', () => {
    const reopened = x01({ currentVisitDarts: darts(3), scores: [321, 501], totalVisits: [0, 0] })
    const recommitted = x01({ currentPlayer: 1, currentVisitDarts: [], scores: [321, 501], totalVisits: [1, 0] })
    expect(triggersFor(reopened, recommitted)).toEqual([{ kind: 'turn', seat: 1 }])
  })
})

describe('other games', () => {
  it('atc: a hit on the target fires nothing (no Target hit effect)', () => {
    const g = (hits: boolean[], target: number) =>
      snap('atc', { currentPlayer: 0, winner: null, targets: [target, 1], currentVisitHits: hits })
    expect(triggersFor(g([false], 3), g([false, true], 4))).toEqual([])
  })
  const cricket = (marks: number[][], currentPlayer = 0) => snap('cricket', { phase: 'game', currentPlayer, winner: null, marks })
  it('cricket: the thrower closing a number', () => {
    expect(
      triggersFor(
        cricket([
          [2, 0],
          [3, 0],
        ]),
        cricket([
          [3, 0],
          [3, 0],
        ]),
      ),
    ).toEqual([{ kind: 'cricket.closed', seat: 0 }])
  })
  it('cricket: a mark that does not close, a number already closed and another seat’s marks fire nothing', () => {
    expect(
      triggersFor(
        cricket([
          [1, 0],
          [3, 0],
        ]),
        cricket([
          [2, 0],
          [3, 0],
        ]),
      ),
    ).toEqual([])
    expect(
      triggersFor(
        cricket([
          [3, 0],
          [0, 0],
        ]),
        cricket([
          [3, 1],
          [0, 0],
        ]),
      ),
    ).toEqual([])
    expect(
      triggersFor(
        cricket([
          [0, 0],
          [2, 0],
        ]),
        cricket([
          [0, 0],
          [3, 0],
        ]),
      ),
    ).toEqual([])
  })
  const p121 = (made: number[]) => snap('p121', { phase: 'game', currentPlayer: 0, winner: null, seats: made.map(m => ({ made: m })) })
  it('121: checking out a target', () => {
    expect(triggersFor(p121([0, 1]), p121([1, 1]))).toEqual([{ kind: 'p121.made', seat: 0 }])
    expect(triggersFor(p121([1, 1]), p121([1, 1]))).toEqual([])
  })
  describe('dungeon', () => {
    type O = {
      hp?: number[]
      seat?: number
      hits?: number[]
      round?: number
      outcome?: string | null
      winner?: number | null
      currentPlayer?: number
    }
    const g = (o: O = {}) =>
      snap('dungeon', {
        phase: o.outcome ? 'ended' : 'battle',
        currentPlayer: o.currentPlayer ?? 0,
        winner: o.winner ?? null,
        outcome: o.outcome ?? null,
        trace: o.hp ? { seat: o.seat ?? 0 } : null,
        battle:
          o.hits || o.hp
            ? {
                round: o.round ?? 2,
                enemies: (o.hp ?? []).map((hp, i) => ({ uid: `e${i}`, hp })),
                lastEnemyTurn: o.hits
                  ? {
                      actions: [
                        {
                          uid: 'e0',
                          id: 'boneSlash',
                          name: 'Bone Slash',
                          hits: o.hits.map((damage, seat) => ({ seat, blocked: 0, damage })),
                          block: 0,
                          summoned: null,
                        },
                      ],
                      burns: [],
                      blockBefore: [],
                    }
                  : null,
              }
            : null,
      })
    it('each dart that lands is a hit, one that brings an enemy to 0 a kill', () => {
      expect(triggersFor(g({ hp: [50, 40] }), g({ hp: [20, 40], seat: 1 }))).toEqual([{ kind: 'dungeon.hit', seat: 1 }])
      // The kill plays once; the next dart on the next enemy is a hit
      expect(triggersFor(g({ hp: [20, 40] }), g({ hp: [0, 40] }))).toEqual([{ kind: 'dungeon.kill', seat: 0 }])
      expect(triggersFor(g({ hp: [0, 40] }), g({ hp: [0, 30] }))).toEqual([{ kind: 'dungeon.hit', seat: 0 }])
      expect(triggersFor(g({ hp: [0, 30] }), g({ hp: [0, 30] }))).toEqual([])
      // An undone dart gives the HP back: nothing plays
      expect(triggersFor(g({ hp: [0, 30] }), g({ hp: [20, 40] }))).toEqual([])
    })
    it("Burn in the enemies' turn is not a hit", () => {
      expect(triggersFor(g({ hp: [50], round: 2 }), g({ hp: [40], round: 3 }))).toEqual([])
    })
    it('the enemy turn hurts each hero it damaged', () => {
      expect(triggersFor(g(), g({ hits: [6, 0, 6] }))).toEqual([
        { kind: 'dungeon.hurt', seat: 0 },
        { kind: 'dungeon.hurt', seat: 2 },
      ])
    })
    it('two identical enemy turns in a row both hurt; a snapshot in the same round does not', () => {
      expect(triggersFor(g({ hits: [6], round: 2 }), g({ hits: [6], round: 3 }))).toEqual([{ kind: 'dungeon.hurt', seat: 0 }])
      expect(triggersFor(g({ hits: [6], round: 3 }), g({ hits: [6], round: 3 }))).toEqual([])
    })
    it('the run ends in Victory or Defeat, never the shared game won', () => {
      expect(triggersFor(g(), g({ outcome: 'victory', winner: 0 }))).toEqual([{ kind: 'dungeon.victory' }])
      expect(triggersFor(g(), g({ outcome: 'defeat', winner: 0 }))).toEqual([{ kind: 'dungeon.defeat' }])
      expect(triggersFor(g({ outcome: 'defeat', winner: 0 }), g({ outcome: 'defeat', winner: 0 }))).toEqual([])
    })
  })
  it('killer: a killer made, a life taken, a player out', () => {
    const seat = (lives: number, killer: boolean, out = false) => ({ lives, killer, out })
    const g = (...seats: ReturnType<typeof seat>[]) => snap('killer', { phase: 'game', currentPlayer: 0, winner: null, seats })
    expect(triggersFor(g(seat(3, false), seat(3, false)), g(seat(3, true), seat(3, false)))).toEqual([{ kind: 'killer.made', seat: 0 }])
    expect(triggersFor(g(seat(3, true), seat(3, false)), g(seat(3, true), seat(2, false)))).toEqual([{ kind: 'killer.lifeLost', seat: 1 }])
    expect(triggersFor(g(seat(3, true), seat(3, false), seat(1, false)), g(seat(3, true), seat(3, false), seat(0, false, true)))).toEqual([
      { kind: 'killer.out', seat: 2 },
    ])
  })

  it('hilo: a life lost', () => {
    const g = (lives: number) => snap('hilo', { phase: 'game', currentPlayer: 0, winner: null, seats: [{ lives }, { lives: 3 }] })
    expect(triggersFor(g(3), g(2))).toEqual([{ kind: 'hilo.lifeLost', seat: 0 }])
  })
  describe('mission', () => {
    type Run = { status: 'playing' | 'completed' | 'failed'; attempts?: number }
    const g = (runs: Run[], winner: number | null = null) =>
      snap('mission', {
        currentPlayer: 0,
        winner,
        runs: runs.map(r => ({ status: r.status, steps: [{ attempts: r.attempts ?? 1 }] })),
      })
    it('a run out of time or given up blinks red and is no win, even as the only run', () => {
      expect(triggersFor(g([{ status: 'playing' }]), g([{ status: 'failed' }], 0))).toEqual([{ kind: 'bust', seat: 0 }])
    })
    it('a failed attempt (the step starts again) blinks red', () => {
      expect(triggersFor(g([{ status: 'playing' }]), g([{ status: 'playing', attempts: 2 }]))).toEqual([{ kind: 'bust', seat: 0 }])
    })
    it('a completed run wins', () => {
      expect(triggersFor(g([{ status: 'playing' }]), g([{ status: 'completed' }], 0))).toEqual([{ kind: 'game.won', seat: 0 }])
    })
    it('with more players the game is won by the first-placed run only when it completed', () => {
      const before = g([{ status: 'completed' }, { status: 'playing' }])
      expect(triggersFor(before, g([{ status: 'completed' }, { status: 'failed' }], 0))).toEqual([
        { kind: 'bust', seat: 1 },
        { kind: 'game.won', seat: 0 },
      ])
      expect(triggersFor(g([{ status: 'failed' }, { status: 'playing' }]), g([{ status: 'failed' }, { status: 'failed' }], 0))).toEqual([
        { kind: 'bust', seat: 1 },
      ])
    })
  })

  it('minigolf: a ball sunk', () => {
    const g = (status: string, strokes: number) =>
      snap('minigolf', {
        currentPlayer: 0,
        winner: null,
        holeIdx: 2,
        balls: [
          { status, strokes },
          { status: 'waiting', strokes: 0 },
        ],
      })
    expect(triggersFor(g('playing', 2), g('holed', 3))).toEqual([{ kind: 'golf.sunk', seat: 0, strokes: 3 }])
  })
  it('minigolf: the last player sinking the hole-ending putt still flashes (balls reset for the next hole in the same snapshot)', () => {
    const before = snap('minigolf', {
      currentPlayer: 1,
      winner: null,
      holeIdx: 0,
      balls: [
        { status: 'holed', strokes: 3 },
        { status: 'playing', strokes: 2 },
      ],
    })
    const after = snap('minigolf', {
      currentPlayer: 0,
      winner: null,
      holeIdx: 1,
      balls: [
        { status: 'waiting', strokes: 0 },
        { status: 'waiting', strokes: 0 },
      ],
      config: { maxStrokes: 6 },
      lastHole: { index: 0, scores: [3, 3] },
    })
    expect(triggersFor(before, after).filter(t => t.kind === 'golf.sunk')).toEqual([{ kind: 'golf.sunk', seat: 1, strokes: 3 }])
  })
  it('minigolf: a seat that runs out of strokes without holing out is not a sink', () => {
    const before = snap('minigolf', {
      currentPlayer: 1,
      winner: null,
      holeIdx: 0,
      balls: [
        { status: 'holed', strokes: 3 },
        { status: 'playing', strokes: 5 },
      ],
    })
    const after = snap('minigolf', {
      currentPlayer: 0,
      winner: null,
      holeIdx: 1,
      balls: [
        { status: 'waiting', strokes: 0 },
        { status: 'waiting', strokes: 0 },
      ],
      config: { maxStrokes: 6 },
      lastHole: { index: 0, scores: [3, 7] },
    })
    expect(triggersFor(before, after).filter(t => t.kind === 'golf.sunk')).toEqual([])
  })
})
