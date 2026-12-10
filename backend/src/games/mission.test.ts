import { describe, expect, it } from 'vitest'
import { applyInput, type GameInput } from '../session/apply.js'
import { newSession, replay, type LoggedInput } from '../session/replay.js'
import type { AnyGameModule, Session, UserAction } from '../session/types.js'
import { MissionSchema, type Mission } from '../shared/missions/types.js'
import { missionModule, type MissionConfig, type MissionState } from './mission.js'
import { GAUNTLET } from '../shared/missions/fixtures.js'
import { estimate } from '../shared/missions/estimate.js'
import { playBotGame } from '../test/botGames.js'
import { seededRng } from '../session/rng.js'
import { supportsBots } from './index.js'

const mission = (o: Partial<Mission> = {}): Mission =>
  MissionSchema.parse({
    name: 'Twenties',
    description: '',
    difficulty: 'easy',
    order: 'in_order',
    onFail: 'retry',
    pause: true,
    rankBy: 'time',
    steps: [
      { type: 'hit', targets: ['S20'], hits: 2, inARow: true, order: 'any' },
      { type: 'score', points: 100, within: 3 },
    ],
    ...o,
  })

const oneStep = (o: Partial<Mission> = {}) =>
  mission({ steps: [{ type: 'hit', targets: ['S20'], hits: 1, inARow: false, order: 'any' }], ...o })

const config = (m: Mission): MissionConfig => ({ missionId: 'm1', test: false, mission: m, highscores: [], bests: {} })

// oxlint-disable-next-line typescript/consistent-type-assertions -- the registry erases the state type
const mod = missionModule as unknown as AnyGameModule

const NAMES = ['Ann', 'Bob', 'Cid']

const start = (m: Mission, players = 1): Session =>
  newSession({
    id: 'g1',
    ownerUserId: 'u0',
    boardId: null,
    module: mod,
    config: config(m),
    seats: NAMES.slice(0, players).map((name, i) => ({
      name,
      userId: `u${i}`,
      controllerUserId: `u${i}`,
      boardId: null,
      boardName: null,
      bot: null,
    })),
    seed: 1,
    createdAt: new Date(0),
  })

const RING = { S: { bed: 'SingleOuter', multiplier: 1 }, D: { bed: 'Double', multiplier: 2 }, T: { bed: 'Triple', multiplier: 3 } } as const

const add = (label: string): UserAction => {
  const ring = RING[label[0] as keyof typeof RING]
  return { type: 'add_dart', segment: { name: label, number: Number(label.slice(1)), ...ring } }
}

const ACTIONS: Record<string, UserAction> = {
  '|': { type: 'takeout' },
  pause: { type: 'mission_pause' },
  resume: { type: 'mission_resume' },
  giveup: { type: 'mission_give_up' },
  clock: { type: 'mission_clock' },
}

/** `|` takes the darts out (the turn passes); a word is a mission action; anything else a dart. */
const inputs = (labels: string): UserAction[] =>
  labels
    .split(' ')
    .filter(Boolean)
    .map(l => ACTIONS[l] ?? add(l))

/** Applies the actions one second apart from `from` s; the log rows a replay reads; whether the game was won. */
function play(session: Session, actions: UserAction[], from = 0): { rows: LoggedInput[]; won: boolean } {
  const rows: LoggedInput[] = []
  let won = false
  actions.forEach((action, i) => {
    const at = new Date((from + i + 1) * 1000)
    const input: GameInput = { source: 'user', action }
    if (applyInput(session, input, at).won) won = true
    rows.push({ seq: rows.length, source: 'user', kind: action.type, data: action, created_at: at })
  })
  return { rows, won }
}

const state = (s: Session) => s.committedState as MissionState
// oxlint-disable-next-line typescript/consistent-type-assertions -- the session erases the state type
const view = (s: Session) => missionModule.view(s.currentState as MissionState, [])

describe('mission game, solo', () => {
  it('plays a mission to the end: the darts and the time', () => {
    const s = start(mission())
    const { won } = play(s, inputs('S20 S20 S1 | T20 T20 |'))
    expect(won).toBe(true)
    const v = view(s)
    expect(v.winner).toBe(0)
    // The clock starts at the first dart (1 s); the score step is done with the last T20 (6 s)
    expect(v.runs[0]).toMatchObject({ status: 'completed', darts: 5, timeMs: 5000, place: 1 })
    expect(missionModule.summarize(state(s), { totalDarts: [5], totalVisits: [2] })[0].stats).toEqual({
      completed: 1,
      stepsDone: 2,
      steps: 2,
      timeMs: 5000,
      darts: 5,
    })
  })

  it('a replay of the log gives the same state', () => {
    const s = start(mission({ onFail: 'restart' }))
    const { rows } = play(s, inputs('S20 S1 S1 | S20 S20 T20 | pause resume T20 T20 |'))
    const again = start(mission({ onFail: 'restart' }))
    replay(again, rows, () => undefined)
    expect(again.committedState).toEqual(s.committedState)
  })

  it('the time limit ends the game at the first input after it; the open visit does not count', () => {
    const s = start(mission({ timeLimit: 30 }))
    play(s, inputs('S20'))
    expect(play(s, inputs('clock'), 40).won).toBe(true)
    expect(view(s).runs[0]).toMatchObject({ status: 'failed', failure: 'time', timeMs: 30_000, darts: 0 })
    expect(s.openVisitEvents).toEqual([])
  })

  it('the clock stops with the deciding dart, not the takeout', () => {
    const s = start(oneStep())
    play(s, inputs('S1 S20'))
    play(s, inputs('|'), 60)
    expect(view(s).runs[0].timeMs).toBe(1000)
  })

  it('give up ends the game failed', () => {
    const s = start(mission())
    expect(play(s, inputs('S20 | giveup')).won).toBe(true)
    expect(view(s).runs[0]).toMatchObject({ status: 'failed', failure: 'gave_up' })
  })

  it('refuses a config that is no mission, or a test run with company', () => {
    expect(missionModule.validate?.({ ...config(mission()), test: true }, [{ name: 'A' }, { name: 'B' }])).toBe(
      'A test run is played alone',
    )
    expect(missionModule.validate?.({ ...config(mission()), mission: { ...mission(), steps: [] } }, [{ name: 'A' }])).toBe(
      'Invalid mission',
    )
    expect(missionModule.validate?.(config(mission()), [{ name: 'A' }, { name: 'B' }])).toBeNull()
  })
})

describe('mission game, players taking turns', () => {
  it('two players alternate visits, each with their own progress', () => {
    const s = start(mission(), 2)
    play(s, inputs('S20 S1 S1 |'))
    expect(view(s)).toMatchObject({ currentPlayer: 1, nextPlayer: 0 })
    play(s, inputs('S20 S20 T20 |'), 4)
    const v = view(s)
    expect(v.currentPlayer).toBe(0)
    // Ann's streak broke twice (two misses in a row: her third attempt); Bob finished the streak and scored 60 of the 100
    expect(v.runs[0].steps[0]).toMatchObject({ attempts: 3, best: 1 })
    expect(v.runs[1].steps[0].doneAt).not.toBeNull()
    expect(v.runs[1].steps[1].progress).toMatchObject({ value: 60, of: 100 })
  })

  it("a player's clock runs only during their turn", () => {
    const s = start(oneStep({ steps: [{ type: 'score', points: 120, within: 6 }] }), 2)
    // Ann: 1 s to 4 s (her takeout); Bob's turn starts with it, and he is done at 6 s: 2 s
    play(s, inputs('T20 S1 S1 | T20 T20 |'))
    expect(view(s).runs[1]).toMatchObject({ status: 'completed', timeMs: 2000 })
    // Ann's turn starts with Bob's takeout (7 s): done with her dart at 8 s, so 3 s + 1 s of her own time
    play(s, inputs('T20'), 7)
    const v = view(s)
    expect(v.runs[0]).toMatchObject({ status: 'completed', timeMs: 4000 })
    expect(v.winner).toBe(1)
  })

  it('three players: one who gives up is out and skipped, the others play on to the end', () => {
    const s = start(oneStep({ steps: [{ type: 'hit', targets: ['S20'], hits: 2, inARow: true, order: 'any' }] }), 3)
    play(s, inputs('S20 | S1 | S20 |'))
    // Ann's turn: she plays on; Bob gives up when it is his turn
    play(s, inputs('S1 |'), 6)
    play(s, inputs('giveup'), 8)
    expect(view(s)).toMatchObject({ currentPlayer: 2, nextPlayer: 0 })
    expect(view(s).runs[1]).toMatchObject({ status: 'failed', failure: 'gave_up', place: null })
    // Cid completes; then Ann, and never back to Bob
    play(s, inputs('S20 |'), 9)
    expect(view(s).currentPlayer).toBe(0)
    const { won } = play(s, inputs('S20 S20 |'), 11)
    expect(won).toBe(true)
    const v = view(s)
    expect(v.runs.map(r => r.place)).toEqual([2, 3, 1])
    expect(v.winner).toBe(2)
    expect(missionModule.summarize(state(s), { totalDarts: [], totalVisits: [] }).map(r => r.placement)).toEqual([2, 3, 1])
  })

  it('ranks by steps done first, then by the time of those who completed', () => {
    const s = start(mission({ timeLimit: 30 }), 2)
    // Ann does the streak; Bob does it too and starts on the score
    play(s, inputs('S20 S20 |'))
    play(s, inputs('S20 S20 S1 |'), 3)
    // Ann's time runs out on step 2: she is out, the turn goes to Bob, who finishes
    play(s, inputs('clock'), 60)
    expect(view(s).runs[0]).toMatchObject({ status: 'failed', failure: 'time' })
    expect(view(s).currentPlayer).toBe(1)
    expect(play(s, inputs('T20 T20 |'), 61).won).toBe(true)
    expect(view(s).runs.map(r => r.place)).toEqual([2, 1])
  })

  it('a replay of a game of three gives the same state', () => {
    const m = mission({ onFail: 'restart', timeLimit: 120 })
    const s = start(m, 3)
    const { rows } = play(s, inputs('S20 S1 | S20 S20 T20 | giveup S1 S1 S1 | S20 S20 T20 | T20 T20 |'))
    const again = start(m, 3)
    replay(again, rows, () => undefined)
    expect(again.committedState).toEqual(s.committedState)
  })
})

describe('mission game, corrections', () => {
  type Timed = [seconds: number, action: UserAction]

  function timeline(s: Session, steps: Timed[]): LoggedInput[] {
    return steps.map(([sec, action], seq) => {
      const at = new Date(sec * 1000)
      applyInput(s, { source: 'user', action }, at)
      return { seq, source: 'user', kind: action.type, data: action, created_at: at }
    })
  }
  // Darts one second apart from 1 s
  const darts = (labels: string): Timed[] => labels.split(' ').map((l, i) => [i + 1, add(l)])
  const fix = (sec: number, visitIndex: number, label: string): Timed => {
    const { segment } = add(label) as Extract<UserAction, { type: 'add_dart' }>
    return [sec, { type: 'correct_dart', visitIndex, segment }]
  }
  const takeout = (sec: number): Timed => [sec, { type: 'takeout' }]

  /** A visit with a wrong dart corrected at 4 s ends exactly like one where the right dart was thrown. */
  function sameAsThrown(m: Mission, wrong: string, at: number, right: string): Session {
    const corrected = start(m)
    const labels = wrong.split(' ')
    timeline(corrected, [...darts(wrong), fix(4, at, right), takeout(5)])
    const thrown = start(m)
    timeline(thrown, [...darts(labels.map((l, i) => (i === at ? right : l)).join(' ')), takeout(5)])
    expect(corrected.committedState).toEqual(thrown.committedState)
    expect(view(corrected)).toEqual(view(thrown))
    return corrected
  }

  const one = (step: Mission['steps'][number], o: Partial<Mission> = {}) => mission({ steps: [step], ...o })

  it.each<[string, Mission, string, number, string, 'completed' | 'playing']>([
    [
      'hit, a streak a wrong miss had reset',
      one({ type: 'hit', targets: ['S20'], hits: 3, inARow: true, order: 'any' }),
      'S20 S1 S20',
      1,
      'S20',
      'completed',
    ],
    [
      'hit in order',
      one({ type: 'hit', targets: ['S1', 'S2', 'S3'], hits: 1, inARow: false, order: 'in_order' }),
      'S1 S5 S3',
      1,
      'S2',
      'completed',
    ],
    [
      'hit, a completing dart corrected away',
      one({ type: 'hit', targets: ['S20'], hits: 1, inARow: false, order: 'any' }),
      'S20',
      0,
      'S1',
      'playing',
    ],
    ['marks', one({ type: 'marks', targets: [20], marks: 6, per: 'total', within: 3 }), 'T20 S20 T19', 2, 'T20', 'completed'],
    [
      'a visit of 60',
      one({ type: 'visits', visits: 1, points: 60, compare: 'at_least', inARow: false }),
      'S20 S20 S1',
      2,
      'S20',
      'completed',
    ],
    ['score', one({ type: 'score', points: 100, within: 3 }), 'S20 T20 S1', 2, 'T20', 'completed'],
    ['a checkout bust undone', one({ type: 'checkout', start: 40, maxDarts: 3, finish: 'double' }), 'S20 S19', 1, 'D10', 'completed'],
    ['a fast leg', one({ type: 'leg', start: 301, within: 30, finish: 'double' }), 'T20 S1 T20', 1, 'T20', 'playing'],
    ['an average', one({ type: 'average', visits: 1, average: 140 }), 'T20 S1 S20', 1, 'T20', 'completed'],
  ])('%s: corrected is as thrown', (_, m, wrong, at, right, status) => {
    expect(view(sameAsThrown(m, wrong, at, right)).runs[0].status).toBe(status)
  })

  it('a failed attempt is un-failed: the attempts and the Start over count go back', () => {
    const m = mission({ onFail: 'restart' })
    const v = view(sameAsThrown(m, 'S20 S1 S20', 1, 'S20'))
    expect(v.runs[0]).toMatchObject({ restarts: 0, active: 1 })
    expect(v.runs[0].steps[0].attempts).toBe(1)
  })

  it('a corrected dart is timed when it was thrown, not when it was corrected', () => {
    const s = start(oneStep())
    timeline(s, [...darts('S1 S1'), fix(30, 1, 'S20'), takeout(31)])
    // The clock starts with the first dart (1 s); the corrected dart was thrown at 2 s
    expect(view(s).runs[0]).toMatchObject({ status: 'completed', timeMs: 1000 })
  })

  it('a correction after the time limit counts a dart thrown in time', () => {
    const m = oneStep({ timeLimit: 60 })
    const corrected = start(m)
    timeline(corrected, [...darts('S1 S1'), fix(70, 1, 'S20'), takeout(71)])
    expect(view(corrected).runs[0]).toMatchObject({ status: 'completed', timeMs: 1000 })
    // Left wrong, the takeout after the limit ends it
    const wrong = start(m)
    timeline(wrong, [...darts('S1 S1'), takeout(71)])
    expect(view(wrong).runs[0]).toMatchObject({ status: 'failed', failure: 'time' })
  })

  it('undo takes a dart back as if it was never thrown', () => {
    const undone = start(oneStep())
    timeline(undone, [...darts('S1 S5'), [3, { type: 'undo_dart' }], [4, add('S20')], takeout(5)])
    const thrown = start(oneStep())
    timeline(thrown, [[1, add('S1')], [4, add('S20')], takeout(5)])
    expect(undone.committedState).toEqual(thrown.committedState)
  })

  it("with turns, a correction changes only the thrower's run and clock", () => {
    const m = mission()
    const corrected = start(m, 2)
    const thrown = start(m, 2)
    const first: Timed[] = [...darts('S20 S20 S1'), takeout(4)]
    timeline(corrected, [...first, [5, add('S1')], [6, add('S1')], fix(7, 0, 'S20'), fix(8, 1, 'S20'), takeout(9)])
    timeline(thrown, [...first, [5, add('S20')], [6, add('S20')], takeout(9)])
    expect(corrected.committedState).toEqual(thrown.committedState)
    // Bob's clock started at Ann's takeout (4 s); his corrected second dart was thrown at 6 s
    expect(view(corrected).runs[1].steps[0].doneAt).toBe(2000)
  })

  it('a replay of the log with corrections gives the same state (a restart)', () => {
    const m = mission({ timeLimit: 60 })
    const s = start(m)
    const rows = timeline(s, [...darts('S20 S1 S20'), fix(9, 1, 'S20'), takeout(10), [11, add('T20')], fix(12, 0, 'T19'), takeout(13)])
    const again = start(m)
    replay(again, rows, () => undefined)
    expect(again.committedState).toEqual(s.committedState)
  })

  it('a finished game takes no correction', () => {
    const s = start(oneStep())
    timeline(s, [[1, add('S20')], takeout(2)])
    const done = structuredClone(s.committedState)
    timeline(s, [fix(3, 0, 'S1')])
    expect(s.committedState).toEqual(done)
    expect(view(s).runs[0].status).toBe('completed')
  })
})

describe('mission game, the inner bull', () => {
  // The board may send the inner bull as 25 × 2 (issue #45); manual entry sends 50 × 1
  const BOARD_INNER = { name: 'Bull', number: 25, bed: 'Double', multiplier: 2 } as const
  const KEYPAD_INNER = { name: 'Bull', number: 50, bed: 'Double', multiplier: 1 } as const
  const OUTER = { name: '25', number: 25, bed: 'Single', multiplier: 1 } as const
  type Seg = typeof BOARD_INNER | typeof KEYPAD_INNER | typeof OUTER

  function throwAll(s: Session, seg: Seg, n: number, board: boolean) {
    for (let index = 0; index < n; index++) {
      const at = new Date((index + 1) * 1000)
      if (board) {
        const dart = { segment: seg, score: seg.number * seg.multiplier }
        applyInput(s, { source: 'board', event: { kind: 'dart.detected', data: { visit_id: 'v1', index, dart, source_seq: index } } }, at)
      } else applyInput(s, { source: 'user', action: { type: 'add_dart', segment: seg } }, at)
    }
    applyInput(s, { source: 'user', action: { type: 'takeout' } }, new Date(10_000))
  }

  const CASES: { name: string; step: Mission['steps'][number]; darts: number; inner: boolean; outer: boolean }[] = [
    {
      name: 'hit DB (inner only)',
      step: { type: 'hit', targets: ['DB'], hits: 1, inARow: false, order: 'any' },
      darts: 1,
      inner: true,
      outer: false,
    },
    {
      name: 'hit B (either bull)',
      step: { type: 'hit', targets: ['B'], hits: 1, inARow: false, order: 'any' },
      darts: 1,
      inner: true,
      outer: true,
    },
    { name: 'marks on 25 (inner 2)', step: { type: 'marks', targets: [25], marks: 2, per: 'total' }, darts: 1, inner: true, outer: false },
    {
      name: 'checkout 50 double out',
      step: { type: 'checkout', start: 50, maxDarts: 3, finish: 'double' },
      darts: 1,
      inner: true,
      outer: false,
    },
    { name: 'score 50 in one dart', step: { type: 'score', points: 50, within: 1 }, darts: 1, inner: true, outer: false },
    {
      name: 'a visit of 150',
      step: { type: 'visits', visits: 1, points: 150, compare: 'at_least', inARow: false },
      darts: 3,
      inner: true,
      outer: false,
    },
    { name: 'average 150 over a visit', step: { type: 'average', visits: 1, average: 150 }, darts: 3, inner: true, outer: false },
  ]

  for (const c of CASES)
    for (const [label, seg, board, done] of [
      ['board inner', BOARD_INNER, true, c.inner],
      ['keypad inner', KEYPAD_INNER, false, c.inner],
      ['board outer', OUTER, true, c.outer],
      ['keypad outer', OUTER, false, c.outer],
    ] as const)
      it(`${c.name}: ${label} ${done ? 'counts' : 'does not'}`, () => {
        const s = start(mission({ steps: [c.step] }))
        throwAll(s, seg, c.darts, board)
        expect(view(s).runs[0].status).toBe(done ? 'completed' : 'playing')
      })

  it('a fast leg takes 50 off for either inner bull, 25 for the outer', () => {
    const step = { type: 'leg', start: 301, within: 30, finish: 'double' } as const
    for (const [seg, board, left] of [
      [BOARD_INNER, true, 251],
      [KEYPAD_INNER, false, 251],
      [OUTER, true, 276],
    ] as const) {
      const s = start(mission({ steps: [step] }))
      throwAll(s, seg, 1, board)
      expect(view(s).runs[0].steps[0].progress.left).toBe(left)
    }
  })

  it('Bull Rush: the inner bull from the board counts for its inner bull and bull checkout steps', () => {
    const s = start(
      mission({
        steps: [
          { type: 'hit', targets: ['DB'], hits: 2, inARow: false, order: 'any' },
          { type: 'checkout', start: 50, maxDarts: 3, finish: 'double' },
        ],
      }),
    )
    throwAll(s, BOARD_INNER, 2, true)
    // The checkout counts whole visits: the next visit's first dart
    throwAll(s, BOARD_INNER, 1, true)
    expect(view(s).runs[0].status).toBe('completed')
  })
})

describe('mission bots', () => {
  const play = (m: Mission, levels: number[], seed = 1) =>
    playBotGame(
      missionModule,
      config(m),
      levels.map(level => ({ level })),
      seededRng(seed),
    ).state

  it('can be seated', () => {
    expect(supportsBots('mission')).toBe(true)
  })

  it('play every step type through to a completed run', () => {
    const everyType = mission({
      steps: [
        { type: 'checkout', start: 61, maxDarts: 9, finish: 'double' },
        { type: 'hit', targets: ['20', 'S19', 'D16', 'B'], hits: 1, inARow: false, order: 'in_order' },
        { type: 'marks', targets: [20, 25], marks: 3, per: 'each' },
        { type: 'visits', compare: 'exactly', points: 26, visits: 1, inARow: false },
        { type: 'visits', compare: 'at_most', points: 10, visits: 1, inARow: false },
        { type: 'score', points: 100, within: 9 },
        { type: 'average', average: 30, visits: 2 },
        { type: 'leg', start: 301, within: 60, finish: 'double' },
      ],
    })
    const s = play(everyType, [18, 18])
    expect(s.runs.map(r => r.status)).toEqual(['completed', 'completed'])
  })

  it('give up a mission they cannot complete, so a game with no time limit still ends', () => {
    const bulls = mission({ timeLimit: undefined, steps: [{ type: 'hit', targets: ['DB'], hits: 9, inARow: true, order: 'any' }] })
    const s = play(bulls, [1])
    expect(s.runs[0]).toMatchObject({ status: 'failed', failure: 'gave_up' })
    expect(s.runs[0].darts).toBeGreaterThanOrEqual(5 * estimate(bulls).darts)
  })

  // A statistical check with a fixed seed: the same runs every time, never flaky. The Gauntlet's 15
  // minutes (2 s a dart here) are too short for a weak bot
  it('complete a mission more often, and in fewer darts, the higher their level', () => {
    const runs = (level: number) =>
      Array.from({ length: 20 }, (_, i) => play(GAUNTLET, [level], i + 1).runs[0]).filter(r => r.status === 'completed')
    const [low, mid, high] = [6, 12, 20].map(runs)
    const darts = (done: MissionState['runs']) => done.reduce((sum, r) => sum + r.darts, 0) / done.length
    expect(low.length).toBeLessThan(mid.length)
    expect(mid.length).toBeLessThan(high.length)
    expect(darts(high)).toBeLessThan(darts(mid))
  })
})
