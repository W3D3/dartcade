import { describe, it, expect } from 'vitest'
import { BULL, pointFor } from '../bots/accuracy.js'
import { soccerGame, soccerModule, type SoccerConfig, type SoccerState } from './soccer.js'
import type { BoardEvent } from '../session/types.js'
import { DOUBLES, labelOf, outcomeOf, soccerStats, type SoccerTurn } from '../shared/soccer.js'

const cfg: SoccerConfig = { goals: 10, unique: false, format: 'singles', bullOff: 'off' }
const dart = (number: number, multiplier: number, index = 0): BoardEvent =>
  ({
    kind: 'dart.detected',
    data: { visit_id: 'v', index, dart: { segment: { name: '', number, bed: '', multiplier }, score: number * multiplier }, source_seq: 1 },
  }) as any
const opened: BoardEvent = { kind: 'visit.opened', data: {} }
const takeout: BoardEvent = { kind: 'takeout.finished', data: {} }

type D = [number, number]
const MISS: D = [0, 0]
const OUTER: D = [25, 1]
const BULLSEYE: D = [25, 2]
const BLANK: D[] = [MISS, MISS, MISS]

const throwAll = (s: SoccerState, v: D[]) => v.reduce((t, [n, m], i) => soccerGame.onBoardEvent(t, dart(n, m, i)).state, s)
/** Plays visits ([number, multiplier] darts each) through the reducer. */
function play(s: SoccerState, ...visits: D[][]): SoccerState {
  for (const v of visits) s = soccerGame.onBoardEvent(throwAll(soccerGame.onBoardEvent(s, opened).state, v), takeout).state
  return s
}
const duo = (c: Partial<SoccerConfig> = {}) => soccerGame.init({ ...cfg, ...c }, [{ name: 'A' }, { name: 'B' }])
const ctx = (n: number) => ({ totalDarts: Array(n).fill(3), totalVisits: Array(n).fill(1) })

describe('config', () => {
  it('takes two players, or two teams', () => {
    expect(soccerGame.validate!(cfg, [{ name: 'A' }, { name: 'B' }])).toBeNull()
    expect(soccerGame.validate!(cfg, [{ name: 'A' }])).not.toBeNull()
    expect(soccerGame.validate!(cfg, [{ name: 'A' }, { name: 'B' }, { name: 'C' }])).not.toBeNull()
    const three = [{ name: 'A' }, { name: 'B' }, { name: 'C' }]
    expect(soccerGame.validate!({ ...cfg, format: 'teams', teams: [0, 1, 0] }, three)).toBeNull()
    expect(soccerGame.validate!({ ...cfg, format: 'teams', teams: [0, 0, 0] }, three)).not.toBeNull()
  })
  it.each([{ goals: 7 }, { goals: '10' }])('refuses %o', bad =>
    expect(soccerGame.validate!({ ...cfg, ...bad } as any, [{ name: 'A' }, { name: 'B' }])).not.toBeNull(),
  )
  it('starts with a bull off and unique doubles by default', () => {
    expect(soccerModule.id).toBe('soccer')
    expect(soccerModule.defaultConfig.bullOff).toBe('wdc')
    expect(soccerModule.defaultConfig.unique).toBe(true)
  })
})

describe('what a dart does', () => {
  it('without the ball: either bull wins it, a double is wasted, the rest does nothing', () => {
    expect(outcomeOf({ number: 25, multiplier: 1 }, false)).toBe('ball')
    expect(outcomeOf({ number: 25, multiplier: 2 }, false)).toBe('ball')
    expect(outcomeOf({ number: 50, multiplier: 2 }, false)).toBe('ball') // a bullseye as 50
    expect(outcomeOf({ number: 16, multiplier: 2 }, false)).toBe('wasted')
    expect(outcomeOf({ number: 20, multiplier: 3 }, false)).toBe('none')
    expect(outcomeOf({ number: 0, multiplier: 0 }, false)).toBe('none')
  })
  it('with the ball: any double or the bullseye is a goal; the outer bull and trebles are not', () => {
    expect(outcomeOf({ number: 16, multiplier: 2 }, true)).toBe('goal')
    expect(outcomeOf({ number: 25, multiplier: 2 }, true)).toBe('goal')
    expect(outcomeOf({ number: 25, multiplier: 1 }, true)).toBe('none')
    expect(outcomeOf({ number: 20, multiplier: 3 }, true)).toBe('none')
  })
  it('labels the darts', () => {
    expect([labelOf({ number: 20, multiplier: 1 }), labelOf({ number: 16, multiplier: 2 }), labelOf({ number: 5, multiplier: 3 })]).toEqual(
      ['S20', 'D16', 'T5'],
    )
    expect([labelOf({ number: 25, multiplier: 1 }), labelOf({ number: 50, multiplier: 2 }), labelOf({ number: 3, multiplier: 0 })]).toEqual(
      ['S25', 'D25', 'Miss'],
    )
  })
})

describe('the ball and goals', () => {
  it('nobody has the ball at kick-off, so doubles count for nothing', () => {
    const s = play(duo(), [[20, 2], [16, 2], MISS])
    expect(s.ball).toBeNull()
    expect(s.goals).toEqual([0, 0])
    expect(s.turns[0].darts.map(d => d.outcome)).toEqual(['wasted', 'wasted', 'none'])
  })
  it('a bull wins the ball, and later darts of the same turn can score', () => {
    const s = play(duo(), [OUTER, [20, 2], [5, 2]])
    expect(s.ball).toBe(0)
    expect(s.goals).toEqual([2, 0])
    expect(s.turns[0]).toEqual({
      seat: 0,
      side: 0,
      ballBefore: null,
      ballAfter: 0,
      darts: [
        { label: 'S25', outcome: 'ball' },
        { label: 'D20', outcome: 'goal' },
        { label: 'D5', outcome: 'goal' },
      ],
    })
  })
  it('a double before the bull in the same turn is wasted: dart order counts', () => {
    const s = play(duo(), [[20, 2], OUTER, MISS])
    expect(s.goals).toEqual([0, 0])
    expect(s.ball).toBe(0)
  })
  it('the bullseye only wins the ball without it, and scores with it', () => {
    const s = play(duo(), [BULLSEYE, BULLSEYE, MISS])
    expect(s.goals).toEqual([1, 0])
  })
  it('the side keeps the ball across turns until the other side hits a bull', () => {
    let s = play(duo(), [OUTER, MISS, MISS], [[20, 2], MISS, MISS])
    expect(s.ball).toBe(0)
    expect(s.goals).toEqual([0, 0]) // B's double came without the ball
    s = play(s, [[16, 2], MISS, MISS], [OUTER, [10, 2], MISS])
    expect(s.ball).toBe(1)
    expect(s.goals).toEqual([1, 1])
  })
  it('ignores darts past the third', () => {
    let s = soccerGame.onBoardEvent(duo(), opened).state
    s = throwAll(s, [OUTER, [1, 2], [2, 2]])
    s = soccerGame.onBoardEvent(s, dart(3, 2, 3)).state
    expect(s.goals).toEqual([2, 0])
  })
})

describe('the end', () => {
  it('the goal that reaches the target ends the game at once; later darts do nothing', () => {
    let s = play(duo({ goals: 5 }), [OUTER, [1, 2], [2, 2]], BLANK, [[3, 2], [4, 2], MISS], BLANK)
    expect(s.goals).toEqual([4, 0])
    s = throwAll(soccerGame.onBoardEvent(s, opened).state, [
      [5, 2],
      [6, 2],
    ])
    expect(s.phase).toBe('finished')
    expect(s.winner).toBe(0)
    expect(s.goals).toEqual([5, 0])
    expect(s.turns.at(-1)?.darts).toEqual([{ label: 'D5', outcome: 'goal' }])
    expect(soccerGame.onBoardEvent(s, takeout).state).toBe(s)
    expect(soccerGame.view(s, []).nextPlayer).toBeNull()
    expect(soccerGame.summarize(s, ctx(2)).map(r => r.placement)).toEqual([1, 2])
  })
  it('summarize works on an unfinished game (a forfeit), ranking by goals', () => {
    const s = play(duo(), BLANK, [OUTER, [20, 2], MISS])
    expect(soccerGame.summarize(s, ctx(2)).map(r => r.placement)).toEqual([2, 1])
    expect(soccerGame.summarize(duo(), ctx(2)).map(r => r.placement)).toEqual([1, 1])
  })
  it('detail and match stats list every turn and the side stats', () => {
    const s = play(
      duo({ goals: 5 }),
      [OUTER, [20, 2], [20, 2]],
      [[1, 2], MISS, MISS],
      [
        [20, 2],
        [16, 2],
        [16, 2],
      ],
    )
    const detail = soccerGame.detail([], s)
    expect(detail).toMatchObject({
      mode: 'soccer',
      goals: 5,
      teamOf: [0, 1],
      sides: [
        { place: 1, goals: 5 },
        { place: 2, goals: 0 },
      ],
    })
    expect(detail.turns).toHaveLength(3)
    const stats = soccerGame.matchStats!([], s)
    const a = stats.seats[0].values
    expect(a).toMatchObject({ goals: 5, ballWins: 1, shots: 5, turnsWithBall: 3, turns: 3, longestRun: 5 })
    expect(stats.seats[1].values).toMatchObject({ goals: 0, wasted: 1, shots: 0 })
  })
})

describe('stats', () => {
  const turn = (seat: number, ballBefore: number | null, ...outcomes: [string, SoccerTurn['darts'][number]['outcome']][]): SoccerTurn => {
    let ball = ballBefore
    for (const [, o] of outcomes) if (o === 'ball') ball = seat
    return { seat, side: seat, ballBefore, ballAfter: ball, darts: outcomes.map(([label, outcome]) => ({ label, outcome })) }
  }
  it('counts possession, shots, runs and the top double', () => {
    const turns = [
      turn(0, null, ['S25', 'ball'], ['D16', 'goal'], ['D16', 'goal']),
      turn(1, 0, ['D20', 'wasted'], ['D25', 'ball'], ['D20', 'goal']),
      turn(0, 1, ['S1', 'none']),
      turn(1, 1, ['D8', 'goal']),
    ]
    expect(soccerStats(turns, 0)).toEqual({
      goals: 2,
      shots: 2,
      ballWins: 1,
      bullseyeWins: 0,
      bullseyeGoals: 0,
      wasted: 0,
      repeats: 0,
      turnsWithBall: 1,
      turns: 4,
      longestRun: 2,
      topDouble: { label: 'D16', goals: 2 },
    })
    expect(soccerStats(turns, 1)).toMatchObject({
      goals: 2,
      shots: 2,
      ballWins: 1,
      bullseyeWins: 1,
      wasted: 1,
      turnsWithBall: 3,
      longestRun: 2,
    })
  })
})

describe('teams', () => {
  const four = [{ name: 'A1' }, { name: 'B1' }, { name: 'A2' }, { name: 'B2' }]
  const team = () => soccerGame.init({ ...cfg, format: 'teams', teams: [0, 1, 0, 1] }, four)
  it('a team shares the ball and the goals; players take turns across the teams', () => {
    let s = play(team(), [OUTER, [20, 2], MISS])
    expect(s.currentPlayer).toBe(1)
    s = play(s, BLANK)
    expect(s.currentPlayer).toBe(2)
    s = play(s, [[16, 2], MISS, MISS])
    expect(s.goals).toEqual([2, 0])
    const v = soccerGame.view(s, four)
    expect(v.teams?.map(t => ({ seats: t.seats, goals: t.goals }))).toEqual([
      { seats: [0, 2], goals: 2 },
      { seats: [1, 3], goals: 0 },
    ])
    expect(soccerGame.matchStats!([], s).seats.map(x => x.values.goals)).toEqual([1, 0, 1, 0])
  })
  it('both players of the winning team share first place', () => {
    const s = play(soccerGame.init({ ...cfg, goals: 5, format: 'teams', teams: [0, 1, 0, 1] }, four), [OUTER, [1, 2], [2, 2]], BLANK, [
      [3, 2],
      [4, 2],
      [5, 2],
    ])
    expect(s.winner).toBe(0)
    expect(soccerGame.summarize(s, ctx(4)).map(r => r.placement)).toEqual([1, 2, 1, 2])
    expect(soccerGame.view(s, four).winner).toBe(0)
  })
})

describe('replay and views', () => {
  it('the same inputs give the same state', () => {
    const run = () => play(duo(), [OUTER, [20, 2], MISS], BLANK, [BULLSEYE, [1, 2], MISS])
    expect(run()).toEqual(run())
  })
  it('a corrected dart replays the open visit from the committed state', () => {
    const before = play(duo(), BLANK)
    const opening = soccerGame.onBoardEvent(before, opened).state
    expect(throwAll(opening, [OUTER, [20, 2]]).goals).toEqual([0, 1])
    // The bull is corrected to S20: the visit refolds without the ball, so D20 is wasted
    const corrected = throwAll(opening, [
      [20, 1],
      [20, 2],
    ])
    expect(corrected.goals).toEqual([0, 0])
    expect(corrected.ball).toBeNull()
    expect(corrected.darts.map(d => d.outcome)).toEqual(['none', 'wasted'])
  })
  it('the view shows the ball, the open darts, the live side stats and who is next', () => {
    const s = throwAll(soccerGame.onBoardEvent(duo(), opened).state, [OUTER, [16, 2]])
    expect(soccerGame.view(s, [])).toMatchObject({
      cfg: { goals: 10 },
      phase: 'game',
      ball: 0,
      goals: [1, 0],
      currentPlayer: 0,
      nextPlayer: 1,
      winner: null,
      darts: [
        { label: 'S25', outcome: 'ball' },
        { label: 'D16', outcome: 'goal' },
      ],
      turns: [],
      sides: [
        { goals: 1, ballWins: 1, shots: 1, turnsWithBall: 1, turns: 1, place: null },
        { goals: 0, turnsWithBall: 0, place: null },
      ],
    })
  })
})

describe('unique doubles', () => {
  const uniq = (c: Partial<SoccerConfig> = {}) => duo({ unique: true, ...c })
  it('a side scores each double once; hitting it again with the ball is no goal', () => {
    const s = play(uniq(), [OUTER, [20, 2], [20, 2]])
    expect(s.goals).toEqual([1, 0])
    expect(s.turns[0].darts.map(d => d.outcome)).toEqual(['ball', 'goal', 'repeat'])
    expect(soccerGame.view(s, []).scored).toEqual([['D20'], []])
  })
  it('with the option off the same double scores every time', () => {
    expect(play(duo(), [OUTER, [20, 2], [20, 2]]).goals).toEqual([2, 0])
  })
  it('the bullseye is a double too: it scores once', () => {
    const s = play(uniq(), [OUTER, BULLSEYE, BULLSEYE])
    expect(s.turns[0].darts.map(d => d.outcome)).toEqual(['ball', 'goal', 'repeat'])
  })
  it('the other side keeps its own set: the same double scores for it', () => {
    const s = play(uniq(), [OUTER, [20, 2], MISS], [OUTER, [20, 2], [20, 2]])
    expect(s.goals).toEqual([1, 1])
    expect(soccerGame.view(s, []).scored).toEqual([['D20'], ['D20']])
  })
  it('teammates share the set', () => {
    const four = [{ name: 'A1' }, { name: 'B1' }, { name: 'A2' }, { name: 'B2' }]
    let s = soccerGame.init({ ...cfg, unique: true, format: 'teams', teams: [0, 1, 0, 1] }, four)
    s = play(s, [OUTER, [16, 2], MISS], BLANK, [[16, 2], [8, 2], MISS])
    expect(s.goals).toEqual([2, 0])
    expect(s.turns[2].darts.map(d => d.outcome)).toEqual(['repeat', 'goal', 'none'])
  })
  it('the last double wins the game: every target stays reachable, and a target past the 21 doubles is refused', () => {
    const numbers = Array.from({ length: 20 }, (_, i) => i + 1)
    let s = soccerGame.onBoardEvent(uniq({ goals: 20 }), opened).state
    s = throwAll(s, [OUTER, [numbers[0], 2], [numbers[1], 2]])
    s = soccerGame.onBoardEvent(s, takeout).state
    for (let i = 2; i < 20; i += 3)
      s = play(
        s,
        BLANK,
        numbers.slice(i, i + 3).map((n): D => [n, 2]),
      )
    expect(s.goals[0]).toBe(20)
    expect(s.phase).toBe('finished')
    expect(soccerGame.validate!({ ...cfg, unique: true, goals: DOUBLES.length + 1 }, [{ name: 'A' }, { name: 'B' }])).not.toBeNull()
  })
  it('a correction replays the open visit against the doubles scored before it', () => {
    const before = play(uniq(), [OUTER, [20, 2], MISS], BLANK)
    const opening = soccerGame.onBoardEvent(before, opened).state
    expect(throwAll(opening, [[20, 2]]).darts[0].outcome).toBe('repeat')
    expect(throwAll(opening, [[19, 2]]).darts[0].outcome).toBe('goal')
  })
  it('summarize ranks an unfinished game by goals, repeats counted apart', () => {
    const s = play(uniq(), [OUTER, [20, 2], [20, 2]])
    expect(soccerGame.summarize(s, ctx(2)).map(r => r.placement)).toEqual([1, 2])
    expect(soccerGame.matchStats!([], s).seats[0].values).toMatchObject({ goals: 1, repeats: 1 })
  })
  it('the same inputs give the same state', () => {
    const run = () => play(uniq(), [OUTER, [20, 2], [20, 2]], [OUTER, [5, 2], MISS])
    expect(run()).toEqual(run())
  })
  it('bots aim at a double the side has not scored, and at the bull without the ball', () => {
    const s = play(uniq(), [OUTER, [20, 2], MISS], BLANK)
    expect(soccerGame.botTarget!(s, 0, 0)).toEqual(pointFor('D16'))
    expect(soccerGame.botTarget!(s, 1, 0)).toEqual(BULL)
  })
})

describe('soccer botTarget', () => {
  it('aims at the bull without the ball, at a double with it, and takes out after three darts', () => {
    expect(soccerGame.botTarget!(duo(), 0, 0)).toEqual(BULL)
    const withBall = play(duo(), [OUTER, MISS, MISS], BLANK)
    expect(soccerGame.botTarget!(withBall, 0, 1)).toEqual(pointFor('D20'))
    expect(soccerGame.botTarget!(withBall, 1, 0)).toEqual(BULL)
    expect(soccerGame.botTarget!(duo(), 0, 3)).toBe('takeout')
  })
})
