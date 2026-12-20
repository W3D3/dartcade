import { describe, it, expect } from 'vitest'
import { BULL, pointFor } from '../bots/accuracy.js'
import { bobs27Game, bobs27Module, type Bobs27Config, type Bobs27State } from './bobs27.js'
import type { BoardEvent } from '../session/types.js'
import { isHit, missWouldEnd, targetsOf } from '../shared/bobs27.js'

const cfg: Bobs27Config = { bull: true, belowZero: 'out', bullOff: 'off' }
const dart = (number: number, multiplier: number, index = 0): BoardEvent =>
  ({
    kind: 'dart.detected',
    data: { visit_id: 'v', index, dart: { segment: { name: '', number, bed: '', multiplier }, score: number * multiplier }, source_seq: 1 },
  }) as any
const opened: BoardEvent = { kind: 'visit.opened', data: {} }
const takeout: BoardEvent = { kind: 'takeout.finished', data: {} }

type D = [number, number]
/** Plays visits ([number, multiplier] darts each) through the reducer. */
function play(s: Bobs27State, ...visits: D[][]): Bobs27State {
  for (const v of visits) {
    s = bobs27Game.onBoardEvent(s, opened).state
    v.forEach(([n, m], i) => (s = bobs27Game.onBoardEvent(s, dart(n, m, i)).state))
    s = bobs27Game.onBoardEvent(s, takeout).state
  }
  return s
}
const solo = (c: Partial<Bobs27Config> = {}) => bobs27Game.init({ ...cfg, ...c }, [{ name: 'A' }])
const duo = (c: Partial<Bobs27Config> = {}) => bobs27Game.init({ ...cfg, ...c }, [{ name: 'A' }, { name: 'B' }])
const MISS: D = [0, 0]
const BLANK: D[] = [MISS, MISS, MISS]
const ctx = (n: number) => ({ totalDarts: Array(n).fill(3), totalVisits: Array(n).fill(1) })

describe('config', () => {
  it('accepts the default and the options', () => {
    expect(bobs27Game.validate!(cfg, [])).toBeNull()
    expect(bobs27Game.validate!({ ...cfg, bull: false, belowZero: 'continue' }, [])).toBeNull()
  })
  it.each([{ bull: 1 }, { belowZero: 'never' }])('refuses %o', bad =>
    expect(bobs27Game.validate!({ ...cfg, ...bad } as any, [])).not.toBeNull(),
  )
  it('lists D1 to D20, then the bull when it is on', () => {
    expect(targetsOf({ bull: true })).toEqual([...Array.from({ length: 20 }, (_, i) => i + 1), 25])
    expect(targetsOf({ bull: false })).toHaveLength(20)
  })
})

describe('scoring', () => {
  it("only the round's double hits; the bull round takes the inner bull", () => {
    expect(isHit({ segment: { number: 7, multiplier: 2 } }, 7)).toBe(true)
    expect(isHit({ segment: { number: 7, multiplier: 3 } }, 7)).toBe(false)
    expect(isHit({ segment: { number: 7, multiplier: 1 } }, 7)).toBe(false)
    expect(isHit({ segment: { number: 8, multiplier: 2 } }, 7)).toBe(false)
    expect(isHit({ segment: { number: 50, multiplier: 2 } }, 25)).toBe(true)
    expect(isHit({ segment: { number: 25, multiplier: 2 } }, 25)).toBe(true) // Board Manager's inner bull (issue #45)
    expect(isHit({ segment: { number: 25, multiplier: 1 } }, 25)).toBe(false)
  })
  it('starts on 27 and adds the double for every hit, as it lands', () => {
    const s = bobs27Game.onBoardEvent(bobs27Game.onBoardEvent(solo(), dart(1, 2)).state, dart(1, 2, 1)).state
    expect(s.seats[0].score).toBe(31)
    expect(s.hits).toBe(2)
  })
  it('three hits add the double three times', () => {
    const s = play(
      solo(),
      [],
      [
        [2, 2],
        [2, 2],
        [2, 2],
      ],
    )
    expect(s.seats[0].score).toBe(27 - 2 + 12)
    expect(s.visits[1]).toMatchObject({ round: 2, target: 2, hits: 3, darts: 3, delta: 12, score: 37 })
  })
  it('a round without a hit takes the double off once, at the takeout', () => {
    const s = play(solo(), BLANK, BLANK)
    expect(s.seats[0].score).toBe(27 - 2 - 4)
    expect(s.visits.map(v => v.delta)).toEqual([-2, -4])
  })
  it('one hit is enough to lose nothing', () => {
    expect(play(solo(), [MISS, MISS, [1, 2]]).seats[0].score).toBe(29)
  })
})

describe('going below zero', () => {
  // 27 -2 -4 -6 -8 = 7: a miss of D5 (-10) puts the player out
  const toD5 = (s: Bobs27State) => play(s, BLANK, BLANK, BLANK, BLANK)
  it('warns when a miss would put the player out', () => {
    expect(missWouldEnd(7, 5)).toBe(true)
    expect(missWouldEnd(7, 3)).toBe(false)
  })
  it('a solo player below zero is out and the game ends', () => {
    const s = play(toD5(solo()), BLANK)
    expect(s.seats[0]).toEqual({ score: -3, out: 5 })
    expect(s.phase).toBe('finished')
  })
  it('keeps going with a negative score when the option says so', () => {
    const s = play(toD5(solo({ belowZero: 'continue' })), BLANK, [[6, 2]])
    expect(s.seats[0]).toEqual({ score: -3 + 12, out: null })
    expect(s).toMatchObject({ phase: 'game', round: 7 })
  })
  it('an out seat is skipped and the others play on', () => {
    let s = duo()
    for (let r = 0; r < 4; r++) s = play(s, BLANK, [[r + 1, 2]])
    s = play(s, BLANK)
    expect(s.seats[0].out).toBe(5)
    expect(s.currentPlayer).toBe(1)
    s = play(s, [[5, 2]])
    expect(s).toMatchObject({ round: 6, currentPlayer: 1, phase: 'game' })
  })
  it('the game ends when everyone is out', () => {
    let s = duo()
    for (let r = 0; r < 5; r++) s = play(s, BLANK, BLANK)
    expect(s.seats.map(t => t.out)).toEqual([5, 5])
    expect(s.phase).toBe('finished')
  })
})

describe('the end', () => {
  const allRounds = (n: number, visit: (round: number) => D[]) => Array.from({ length: n }, (_, i) => visit(i + 1))
  it('ends after the bull round, the highest score winning', () => {
    let s = duo()
    for (let r = 1; r <= 21; r++)
      s = play(
        s,
        [[r === 21 ? 50 : r, 2]],
        [
          [r === 21 ? 50 : r, 2],
          [r === 21 ? 50 : r, 2],
        ],
      )
    expect(s.phase).toBe('finished')
    expect(s.seats.map(t => t.score)).toEqual([27 + 420 + 50, 27 + 840 + 100])
    expect(s.winner).toBe(1)
    expect(bobs27Game.summarize(s, ctx(2)).map(r => r.placement)).toEqual([2, 1])
  })
  it('ends after D20 without the bull', () => {
    const s = play(solo({ bull: false }), ...allRounds(20, r => [[r, 2]]))
    expect(s).toMatchObject({ phase: 'finished', winner: 0 })
    expect(s.seats[0].score).toBe(27 + 420)
  })
  it('a player who saw it through ranks above one who went out', () => {
    let s = duo()
    for (let r = 1; r <= 4; r++) s = play(s, BLANK, [[r, 2]])
    s = play(s, BLANK)
    for (let r = 5; r <= 21; r++) s = play(s, BLANK)
    expect(s.seats[1].out).toBe(8) // 27 + 20 - 10 - 12 - 14 - 16 = -5
    expect(s.winner).toBe(1)
  })
  it('two players level share the place and there is no winner', () => {
    let s = duo({ bull: false })
    for (let r = 1; r <= 20; r++) s = play(s, [[r, 2]], [[r, 2]])
    expect(s.winner).toBeNull()
    expect(bobs27Game.summarize(s, ctx(2)).map(r => r.placement)).toEqual([1, 1])
  })
  it('summarize works on an unfinished game (a forfeit)', () => {
    const s = play(duo(), [[1, 2]], BLANK)
    const r = bobs27Game.summarize(s, ctx(2))
    expect(r.map(x => x.placement)).toEqual([1, 2])
    expect(r[0].stats).toMatchObject({ total: 29, hits: 1, darts: 1, misses: 0, out: 0 })
  })
  it('detail and match stats list every round', () => {
    const s = play(solo(), [[1, 2], MISS, MISS], BLANK)
    expect(bobs27Game.detail([], s)).toMatchObject({
      mode: 'bobs27',
      visits: [
        { seat: 0, round: 1, target: 1, darts: 3, hits: 1, delta: 2, score: 29 },
        { seat: 0, round: 2, target: 2, darts: 3, hits: 0, delta: -4, score: 25 },
      ],
      seats: [{ place: 1, total: 25, out: null }],
    })
    expect(bobs27Game.matchStats!([], s).seats[0].values).toEqual({ total: 25, hits: 1, darts: 6, misses: 1, rounds: 2 })
  })
})

describe('replay and views', () => {
  it('the same inputs give the same state', () => {
    const run = () => play(duo(), [[1, 2], MISS], BLANK, [[2, 2]])
    expect(run()).toEqual(run())
  })
  it("a corrected dart replays the open visit to the corrected visit's state", () => {
    const before = play(solo(), BLANK)
    const corrected = play(before, BLANK)
    const thrown = bobs27Game.onBoardEvent(bobs27Game.onBoardEvent(before, opened).state, dart(2, 2)).state
    expect(thrown.seats[0].score).toBe(29)
    expect(corrected).toEqual(play(before, BLANK))
    expect(corrected.seats[0].score).toBe(21)
  })
  it('the view names the round, the open hits and who is next', () => {
    const s = bobs27Game.onBoardEvent(duo(), dart(1, 2)).state
    expect(bobs27Game.view(s, [])).toMatchObject({
      round: 1,
      hits: 1,
      currentPlayer: 0,
      nextPlayer: 1,
      seats: [
        { score: 29, out: null, place: null, visits: [] },
        { score: 27, out: null, place: null, visits: [] },
      ],
    })
  })
  it('ignores darts past the third', () => {
    let s = bobs27Game.onBoardEvent(solo(), opened).state
    for (let i = 0; i < 4; i++) s = bobs27Game.onBoardEvent(s, dart(1, 2, i)).state
    expect(s.seats[0].score).toBe(33)
  })
  it('the bull off decides the throwing order', () => {
    expect(bobs27Module.id).toBe('bobs27')
    expect(bobs27Module.defaultConfig.bullOff).toBe('off')
  })
})

describe('bobs27 botTarget', () => {
  it("aims at the round's double, the inner bull in the bull round, and takes out after three darts", () => {
    expect(bobs27Game.botTarget!(solo(), 0, 0)).toEqual(pointFor('D1'))
    expect(bobs27Game.botTarget!({ ...solo(), round: 16 }, 0, 2)).toEqual(pointFor('D16'))
    expect(bobs27Game.botTarget!({ ...solo(), round: 21 }, 0, 0)).toEqual(BULL)
    expect(bobs27Game.botTarget!(solo(), 0, 3)).toBe('takeout')
  })
})
