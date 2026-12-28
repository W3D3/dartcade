import { afterEach, describe, expect, it } from 'vitest'
import { applyInput } from '../session/apply.js'
import { newSession, replay, type LoggedInput } from '../session/replay.js'
import type { AnyGameModule, Session, UserAction } from '../session/types.js'
import { seededRng } from '../session/rng.js'
import { PRESETS, resolvePresetTime, type BombSpec } from '../shared/defuse.js'
import { setPresetTimes } from './defusePresetTimes.js'
import { defuseModule, type DefuseConfig, type DefuseState } from './defuse.js'

// grey 40, blue 36, yellow 50, grey 40: every number fixed by its range
const BOMB: BombSpec = {
  wires: ['grey', 'blue', 'yellow', 'grey'],
  colours: [],
  ranges: { grey: { min: 40, max: 40 }, blue: { min: 36, max: 36 }, yellow: { min: 50, max: 50 } },
  timeS: 60,
}
const cfg = (o: Partial<DefuseConfig> = {}): DefuseConfig => ({
  difficulty: 'custom',
  custom: BOMB,
  penaltyS: 15,
  bullValue: '25_50',
  ...o,
})

// oxlint-disable-next-line typescript/consistent-type-assertions -- the registry erases the state type
const mod = defuseModule as unknown as AnyGameModule

const start = (players = 1, c = cfg()): Session =>
  newSession({
    id: 'g1',
    ownerUserId: 'u0',
    boardId: null,
    module: mod,
    config: c,
    seats: Array.from({ length: players }, (_, i) => ({
      name: `P${i}`,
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
const add = (label: string): UserAction =>
  label === 'M'
    ? { type: 'add_dart', segment: { name: 'Miss', number: 0, bed: 'Outside', multiplier: 0 } }
    : { type: 'add_dart', segment: { name: label, number: Number(label.slice(1)), ...RING[label[0] as keyof typeof RING] } }
const ACTIONS: Record<string, UserAction> = { '|': { type: 'takeout' }, clock: { type: 'defuse_clock' }, undo: { type: 'undo_dart' } }

/** Each word one second apart from `from` s: `|` a takeout, `clock` the screen's 0, else a dart. */
function play(s: Session, words: string, from = 0, rows: LoggedInput[] = []): { rows: LoggedInput[]; won: boolean } {
  let won = false
  words
    .split(' ')
    .filter(Boolean)
    .forEach((w, i) => {
      const action = ACTIONS[w] ?? add(w)
      const at = new Date((from + i + 1) * 1000)
      if (applyInput(s, { source: 'user', action }, at).won) won = true
      rows.push({ seq: rows.length, source: 'user', kind: action.type, data: action, created_at: at })
    })
  return { rows, won }
}
const at = (s: Session, sec: number, action: UserAction) => applyInput(s, { source: 'user', action }, new Date(sec * 1000))

const state = (s: Session) => s.currentState as DefuseState
const view = (s: Session) => defuseModule.view(state(s), [])

describe('config', () => {
  it('accepts the presets and a custom bomb', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const)
      expect(defuseModule.validate!(cfg({ difficulty }), [{ name: 'A' }])).toBeNull()
    expect(defuseModule.validate!(cfg(), [{ name: 'A' }])).toBeNull()
  })
  it.each([{ penaltyS: 5 }, { bullValue: '50' }, { difficulty: 'expert' }, { custom: { ...BOMB, wires: ['grey'] } }])('refuses %o', bad =>
    expect(defuseModule.validate!(cfg(bad as Partial<DefuseConfig>), [{ name: 'A' }])).not.toBeNull(),
  )
  it('seats 1 to 4', () => {
    expect(defuseModule.validate!(cfg(), [])).not.toBeNull()
    expect(defuseModule.validate!(cfg(), Array(5).fill({ name: 'A' }))).not.toBeNull()
  })
  it('deals the same bomb from the same seed', () => {
    const a = defuseModule.init(cfg({ difficulty: 'hard' }), [{ name: 'A' }], seededRng(3))
    expect(defuseModule.init(cfg({ difficulty: 'hard' }), [{ name: 'A' }], seededRng(3)).wires).toEqual(a.wires)
    expect(a.timeS).toBe(PRESETS.hard.timeS)
  })
})

describe('cutting wires', () => {
  it.each([
    ['the first dart', 'D20', ['cut']],
    ['the second dart', 'S20 D10', ['scored', 'cut']],
    ['the third dart', 'S10 S10 D10', ['scored', 'scored', 'cut']],
  ])('a cut on %s ends the visit: no more darts, no route, the next wire waits', (_, darts, results) => {
    const s = start()
    play(s, darts)
    expect(view(s).wires[0].cut).toBe(true)
    expect(view(s).visitLocked).toBe(true)
    expect(view(s).route).toBeNull()
    expect(defuseModule.botTarget?.(state(s), 0, results.length)).toBe('takeout')
    play(s, 'D18', 10)
    expect(view(s).visit.map(d => d.result)).toEqual(results)
    expect(view(s).wires[1].cut).toBe(false)
    expect(state(s).attempts).toEqual([{ seat: 0, wire: 0, darts: results.length, result: 'cut' }])
  })

  it('starts the next visit on the next wire at its full number', () => {
    const s = start()
    play(s, 'D20 |')
    expect(view(s).visitLocked).toBe(false)
    expect(view(s).live).toBe(1)
    expect(view(s).wires[1].left).toBe(36)
    expect(view(s).route).toEqual(['D18'])
    expect(state(s).attempts).toEqual([{ seat: 0, wire: 0, darts: 1, result: 'cut' }])
  })

  it('puts the wire back to its number when a visit ends without a cut', () => {
    const s = start()
    play(s, 'S20 S10 M |')
    expect(view(s).wires[0]).toMatchObject({ cut: false, left: 40 })
    expect(state(s).attempts).toEqual([{ seat: 0, wire: 0, darts: 3, result: 'none' }])
    expect(state(s).deadline).toBe(61_000)
  })

  it('never busts on a miss', () => {
    const s = start()
    play(s, 'M M')
    expect(view(s).visitLocked).toBe(false)
    expect(view(s).busts).toBe(0)
  })

  it.each([
    ['below 0', 'T20', 0],
    ['the wrong last dart (blue)', 'D20 | S20 S16', 1],
    ['a dead end (blue)', 'D20 | S20 S15', 1],
    ['the wrong last dart (yellow)', 'D20 | T12 | S20 T10', 2],
    ['a dead end (yellow)', 'D20 | T12 | S17 D16', 2],
  ])('busts on %s: the penalty, the wire back, the visit over', (_, darts, wire) => {
    const s = start()
    play(s, darts)
    expect(view(s).busts).toBe(1)
    expect(state(s).live).toBe(wire)
    expect(state(s).left).toBe(state(s).wires[wire].number)
    expect(view(s).visitLocked).toBe(true)
    expect(state(s).deadline).toBe(61_000 - 15_000)
    expect(state(s).attempts.at(-1)?.result).toBe('bust')
  })

  it('cuts a blue wire on a double or a treble, a yellow on a double or the bull', () => {
    for (const darts of ['D20 | D18', 'D20 | T12', 'D20 | S16 D10']) {
      const s = start()
      play(s, darts)
      expect(view(s).wires[1].cut, darts).toBe(true)
    }
    for (const darts of ['D20 | T12 | D25', 'D20 | T12 | S10 D20']) {
      const s = start()
      play(s, darts)
      expect(view(s).wires[2].cut, darts).toBe(true)
    }
  })

  it('defuses on the last cut: the clock stops on that dart, the takeout ends the game', () => {
    const s = start()
    expect(play(s, 'D20 | T12 | D25 | S20 S20').won).toBe(false)
    expect(at(s, 90, { type: 'takeout' }).won).toBe(true)
    expect(view(s).outcome).toBe('defused')
    expect(view(s).timeLeftMs).toBe(61_000 - 8_000)
    expect(view(s).wires.map(w => w.cutBy)).toEqual([0, 0, 0, 0])
    expect(view(s).wires.map(w => w.cutAt)).toEqual([0, 2_000, 4_000, 7_000])
  })
})

describe('no outshot: the wire can no longer be cut in this visit', () => {
  // yellow 170 needs all three darts
  const big = (o: Partial<BombSpec> = {}) =>
    cfg({
      custom: { ...BOMB, wires: ['yellow', 'grey', 'blue', 'grey'], ranges: { ...BOMB.ranges, yellow: { min: 170, max: 170 } }, ...o },
    })

  it.each([
    ['after the first dart (yellow 170)', 'S20', 0, big()],
    ['after the second dart (grey)', 'S17 M', 0, cfg()],
    ['after the second dart (blue)', 'D20 | S10 S3', 1, cfg()],
    ['after the second dart (yellow)', 'D20 | T12 | S20 S19', 2, cfg()],
  ])('%s: the visit ends, the wire goes back, no penalty', (_, darts, wire, c) => {
    const s = start(1, c)
    play(s, darts)
    expect(view(s).visitLocked).toBe(true)
    expect(view(s).visit.at(-1)?.result).toBe('noout')
    expect(view(s).route).toBeNull()
    expect(state(s).live).toBe(wire)
    expect(state(s).left).toBe(state(s).wires[wire].number)
    expect(state(s).attempts.at(-1)?.result).toBe('noout')
    expect(view(s).busts).toBe(0)
    expect(state(s).deadline).toBe(state(s).startedAt! + 60_000)
  })

  it('takes no more darts, and the takeout starts the next visit on the full wire', () => {
    const s = start(2)
    play(s, 'S17 M S3')
    expect(state(s).visit).toHaveLength(2)
    expect(state(s).attempts).toEqual([{ seat: 0, wire: 0, darts: 2, result: 'noout' }])
    play(s, '|', 3)
    expect(view(s).currentPlayer).toBe(1)
    expect(view(s).visitLocked).toBe(false)
    expect(view(s).wires[0].left).toBe(40)
    expect(view(s).route).not.toBeNull()
  })

  it('reopens the visit when a correction makes the wire cuttable again, and gives no time back', () => {
    const s = start()
    play(s, 'S17 M')
    at(s, 30, { type: 'correct_dart', visitIndex: 1, segment: { name: 'S3', number: 3, bed: 'SingleOuter', multiplier: 1 } })
    expect(view(s).visitLocked).toBe(false)
    expect(view(s).visit.map(d => d.result)).toEqual(['scored', 'scored'])
    expect(view(s).route).not.toBeNull()
    expect(state(s).attempts).toEqual([])
    expect(state(s).deadline).toBe(61_000)
  })

  it('a bust is still a bust, not a no outshot', () => {
    const s = start()
    play(s, 'S20 T10')
    expect(view(s).visit.at(-1)?.result).toBe('bust')
    expect(view(s).busts).toBe(1)
  })
})

describe('the clock', () => {
  it('starts with the first dart', () => {
    const s = start()
    at(s, 30, add('S1'))
    expect(state(s).startedAt).toBe(30_000)
    expect(state(s).deadline).toBe(90_000)
  })

  it('goes off at 0 when the screen asks, with no dart thrown', () => {
    const s = start()
    play(s, 'S1 |')
    expect(at(s, 30, { type: 'defuse_clock' }).won).toBe(false)
    expect(at(s, 61, { type: 'defuse_clock' }).won).toBe(true)
    expect(view(s)).toMatchObject({ outcome: 'boom', timeLeftMs: 0, boom: { wire: 0, left: 40 } })
    expect(view(s).elapsedMs).toBe(state(s).timeS * 1000)
  })

  it('keeps the darts of the open visit thrown in time when the clock runs out', () => {
    const s = start()
    play(s, 'D20 | S10')
    expect(at(s, 70, { type: 'defuse_clock' }).won).toBe(true)
    expect(view(s).wires[0].cut).toBe(true)
    expect(view(s).boom).toEqual({ wire: 1, left: 26 })
    expect(state(s).attempts.map(a => [a.wire, a.darts, a.result])).toEqual([
      [0, 1, 'cut'],
      [1, 1, 'none'],
    ])
    expect(defuseModule.summarize(state(s), { totalDarts: [2], totalVisits: [2] })[0].stats).toMatchObject({
      wiresCut: 1,
      cuts: 1,
      darts: 2,
    })
  })

  it('counts no dart that arrives after the deadline', () => {
    const s = start()
    play(s, 'D20 S16 |')
    expect(at(s, 70, add('D18')).won).toBe(true)
    expect(view(s).outcome).toBe('boom')
    expect(view(s).wires[1].cut).toBe(false)
  })

  it('goes off when a bust takes the last of the time', () => {
    const s = start(1, cfg({ penaltyS: 30 }))
    play(s, 'S1 |')
    at(s, 40, add('T20'))
    expect(view(s).outcome).toBe('boom')
  })

  it('runs through takeouts and between seats', () => {
    const s = start(2)
    play(s, 'S1 | S1 |')
    expect(state(s).deadline).toBe(61_000)
    expect(view(s).currentPlayer).toBe(0)
  })

  it('gives no time back for a correction', () => {
    const s = start()
    play(s, 'S20 D10')
    at(s, 50, { type: 'correct_dart', visitIndex: 0, segment: { name: 'S20', number: 20, bed: 'SingleOuter', multiplier: 1 } })
    expect(state(s).deadline).toBe(61_000)
    expect(state(s).wires[0].cutAt).toBe(2_000)
    // The cut wire is uncut again by the correction: the visit reopens, the clock goes on from where it is
    at(s, 51, { type: 'correct_dart', visitIndex: 1, segment: { name: 'S10', number: 10, bed: 'SingleOuter', multiplier: 1 } })
    expect(state(s).live).toBe(0)
    expect(view(s).visitLocked).toBe(false)
    expect(view(s).wires[0].left).toBe(10)
    expect(state(s).attempts).toEqual([])
    expect(state(s).startedAt).toBe(1_000)
    at(s, 52, add('D5'))
    expect(state(s).wires[0].cutAt).toBe(52_000)
    expect(at(s, 62, { type: 'defuse_clock' }).won).toBe(true)
  })
})

describe('co-op', () => {
  it('alternates seats by visit in lobby order, sharing one bomb', () => {
    const s = start(3)
    play(s, 'D20 S2 S2 | T12 | S1 |')
    expect(state(s).attempts.map(a => [a.seat, a.wire, a.result])).toEqual([
      [0, 0, 'cut'],
      [1, 1, 'cut'],
      [2, 2, 'none'],
    ])
    expect(view(s).currentPlayer).toBe(0)
    expect(view(s).wires.map(w => w.cutBy)).toEqual([0, 1, null, null])
  })

  it('shares the result: every seat places first', () => {
    const s = start(2)
    play(s, 'D20 | T12 | D25 | S20 S20')
    const results = defuseModule.summarize(state(s), { totalDarts: [2, 3], totalVisits: [2, 2] })
    expect(results.map(r => r.placement)).toEqual([1, 1])
    expect(results[0].stats).toMatchObject({ victory: 1, wiresCut: 4, cuts: 2, darts: 2 })
    expect(results[1].stats).toMatchObject({ victory: 1, cuts: 2, darts: 3 })
  })

  it('keeps a best per preset, none for a custom bomb', () => {
    const s = start()
    play(s, 'D20 | T12 | D25 | S20 S20')
    expect(defuseModule.summarize(state(s), { totalDarts: [5], totalVisits: [4] })[0].stats).not.toHaveProperty('customTimeLeftMs')
    const normal = defuseModule.init(cfg({ difficulty: 'normal' }), [{ name: 'A' }])
    const done: DefuseState = { ...normal, outcome: 'defused', phase: 'finished', startedAt: 0, deadline: 240_000, endedAt: 100_000 }
    expect(defuseModule.summarize(done, { totalDarts: [0], totalVisits: [0] })[0].stats.normalTimeLeftMs).toBe(140_000)
  })
})

describe('the record', () => {
  it('summarizes a game nobody finished (a forfeit)', () => {
    const s = start(2)
    play(s, 'S1 |')
    const results = defuseModule.summarize(state(s), { totalDarts: [1, 0], totalVisits: [1, 0] })
    expect(results.map(r => r.stats.victory)).toEqual([0, 0])
  })

  it('replays to the same state', () => {
    const s = start(2)
    const { rows } = play(s, 'D20 S1 S1 | T12 S17 | D25 S20 S20')
    const again = start(2)
    replay(again, rows, () => undefined)
    expect(again.currentState).toEqual(s.currentState)
  })

  it('details who cut each wire', () => {
    const s = start()
    play(s, 'D20 | T12 | D25 | S20 S20')
    const detail = defuseModule.detail([], state(s))
    expect(detail.wires.map(w => [w.colour, w.number, w.cutBy])).toEqual([
      ['grey', 40, 0],
      ['blue', 36, 0],
      ['yellow', 50, 0],
      ['grey', 40, 0],
    ])
    expect(detail.attempts).toHaveLength(4)
  })
})

describe('preset times from the flags', () => {
  const normal = cfg({ difficulty: 'normal' })
  const withTimes = (secs: number) =>
    setPresetTimes({ easy: () => Promise.resolve(secs), normal: () => Promise.resolve(secs), hard: () => Promise.resolve(secs) })
  afterEach(() =>
    setPresetTimes({
      easy: () => Promise.resolve(PRESETS.easy.timeS),
      normal: () => Promise.resolve(PRESETS.normal.timeS),
      hard: () => Promise.resolve(PRESETS.hard.timeS),
    }),
  )

  it('a new game takes the time the flag has now', async () => {
    withTimes(300)
    const prepared = await defuseModule.prepareConfig?.(normal, seededRng(1))
    expect(prepared?.presetTimeS).toBe(300)
    expect(defuseModule.init(prepared ?? normal, [{ name: 'A' }]).timeS).toBe(300)
  })

  it('a stored game keeps its time when the flag changes later', async () => {
    withTimes(300)
    const stored = await defuseModule.prepareConfig?.(normal, seededRng(1))
    withTimes(90)
    expect(defuseModule.init(stored ?? normal, [{ name: 'A' }]).timeS).toBe(300)
  })

  it('without a stored time the preset plays its default, and Custom is left alone', async () => {
    expect(defuseModule.init(normal, [{ name: 'A' }]).timeS).toBe(PRESETS.normal.timeS)
    expect(await defuseModule.prepareConfig?.(cfg(), seededRng(1))).toEqual(cfg())
  })

  it('an illegal flag value plays the default', () => {
    expect(resolvePresetTime('hard', 100)).toBe(PRESETS.hard.timeS)
    expect(resolvePresetTime('hard', 30)).toBe(PRESETS.hard.timeS)
    expect(resolvePresetTime('hard', 600)).toBe(600)
  })
})
