import { describe, it, expect } from 'vitest'
import { killerGame, killerModule, placementsOf, type KillerConfig, type KillerState } from './killer.js'
import { applyInput, type GameInput } from '../session/apply.js'
import { newSession, replay, type LoggedInput } from '../session/replay.js'
import { seededRng } from '../session/rng.js'
import type { AnyGameModule, BoardEvent, Session, UserAction } from '../session/types.js'
import { pointFor } from '../bots/accuracy.js'

const cfg = killerGame.defaultConfig
const RING: Record<string, number> = { S: 1, D: 2, T: 3 }
/** 'D7' → number 7, multiplier 2; 'M' a miss, 'B' the outer bull. */
const seg = (label: string) =>
  label === 'M'
    ? { number: 0, multiplier: 0 }
    : label === 'B'
      ? { number: 25, multiplier: 1 }
      : { number: Number(label.slice(1)), multiplier: RING[label[0]] }
const dart = (label: string, index = 0): BoardEvent =>
  ({
    kind: 'dart.detected',
    data: { visit_id: 'v', index, dart: { segment: { name: label, bed: '', ...seg(label) }, score: 0 }, source_seq: 1 },
  }) as any
const opened: BoardEvent = { kind: 'visit.opened', data: {} }
const takeout: BoardEvent = { kind: 'takeout.finished', data: {} }
const players = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i}` }))

/** Plays visits (dart labels, space separated) through the reducer. */
function play(s: KillerState, ...visits: string[]): KillerState {
  for (const v of visits) {
    s = killerGame.onBoardEvent(s, opened).state
    v.split(' ')
      .filter(Boolean)
      .forEach((l, i) => (s = killerGame.onBoardEvent(s, dart(l, i)).state))
    s = killerGame.onBoardEvent(s, takeout).state
  }
  return s
}
/** A game in play with seat i owning number i + 1. */
const game = (n = 3, c: Partial<KillerConfig> = {}): KillerState => ({
  ...killerGame.init({ ...cfg, ...c }, players(n)),
  numbers: Array.from({ length: n }, (_, i) => i + 1),
})
const act = (s: KillerState, type: 'killer_shuffle' | 'killer_start') => killerGame.onUserAction(s, { type }).state

describe('config', () => {
  it('takes the classic defaults', () => {
    expect(cfg).toMatchObject({ lives: 3, numbers: 'random', ring: 'double', hitsToKiller: 1, ownHit: 'lose' })
    expect(killerGame.validate!(cfg, players(3))).toBeNull()
    expect(killerGame.validate!(cfg, players(2))).toBeNull()
  })
  it.each([
    { lives: 0 },
    { lives: 6 },
    { lives: 2.5 },
    { hitsToKiller: 0 },
    { hitsToKiller: 4 },
    { ring: 'outer' },
    { ownHit: 'win' },
    { numbers: 'lobby' },
  ])('refuses %o', bad => expect(killerGame.validate!({ ...cfg, ...bad } as any, players(3))).not.toBeNull())
  it('needs 2 to 20 players: one number each', () => {
    expect(killerGame.validate!(cfg, players(1))).not.toBeNull()
    expect(killerGame.validate!(cfg, players(20))).toBeNull()
    expect(killerGame.validate!(cfg, players(21))).not.toBeNull()
  })
})

describe('dealing numbers at random', () => {
  it('gives every seat its own number, the same for the same seed', () => {
    const a = killerGame.init(cfg, players(8), seededRng(42))
    const b = killerGame.init(cfg, players(8), seededRng(42))
    expect(a.numbers).toEqual(b.numbers)
    expect(new Set(a.numbers).size).toBe(8)
    expect(a.numbers.every(n => n !== null && n >= 1 && n <= 20)).toBe(true)
    expect(a.phase).toBe('game')
    expect(killerGame.init(cfg, players(8), seededRng(43)).numbers).not.toEqual(a.numbers)
  })
})

describe('throwing for numbers', () => {
  const draw = (n = 3) => killerGame.init({ ...cfg, numbers: 'throw' }, players(n), seededRng(1))

  it('keeps the first free number; a taken number or a miss throws again', () => {
    let s = play(draw(), 'S7')
    expect(s.numbers).toEqual([7, null, null])
    expect(s.currentPlayer).toBe(1)
    s = play(s, 'T7 M')
    expect(s.numbers).toEqual([7, null, null])
    expect(s.currentPlayer).toBe(1) // no number yet: throws again
    s = play(s, 'B D14 S20')
    expect(s.numbers).toEqual([7, 14, null]) // S20 after the number is ignored
    expect(s.draws.map(d => d.result)).toEqual(['got', 'taken', 'miss', 'miss', 'got'])
    expect(killerGame.view(s, []).visitLocked).toBe(false)
  })

  it('locks the visit once the thrower has a number', () => {
    const s = killerGame.onBoardEvent(killerGame.onBoardEvent(draw(), opened).state, dart('S5')).state
    expect(killerGame.view(s, []).visitLocked).toBe(true)
  })

  it('starts only once every seat has a number, from the first in the order', () => {
    let s = play(draw(), 'S7', 'S14')
    expect(act(s, 'killer_start')).toBe(s)
    s = play(s, 'S3')
    s = act(s, 'killer_start')
    expect(s).toMatchObject({ phase: 'game', currentPlayer: 0, round: 1, numbers: [7, 14, 3] })
  })

  it('Shuffle the rest deals the free numbers from the seeded pool', () => {
    const s = act(play(draw(4), 'S7'), 'killer_shuffle')
    const again = act(play(draw(4), 'S7'), 'killer_shuffle')
    expect(s.numbers).toEqual(again.numbers)
    expect(s.numbers[0]).toBe(7)
    expect(new Set(s.numbers).size).toBe(4)
    expect(s.phase).toBe('draw')
    expect(act(s, 'killer_start').phase).toBe('game')
  })

  it('draws in the bull off order', () => {
    const s = killerModule.init({ ...cfg, numbers: 'throw', bullOff: 'off', startWith: 2 } as any, players(3), seededRng(1))
    expect(killerModule.view(s, players(3))).toMatchObject({ phase: 'draw', currentPlayer: 2 })
  })
})

describe('becoming a killer', () => {
  it.each([
    { ring: 'double', hits: 1, visits: ['D1'], killer: true },
    { ring: 'double', hits: 1, visits: ['S1 T1'], killer: false },
    { ring: 'double', hits: 2, visits: ['D1'], killer: false },
    { ring: 'double', hits: 2, visits: ['D1', 'M', 'M', 'D1'], killer: true },
    { ring: 'treble', hits: 1, visits: ['T1'], killer: true },
    { ring: 'treble', hits: 1, visits: ['D1 S1'], killer: false },
    { ring: 'segment', hits: 1, visits: ['S1'], killer: true },
    { ring: 'segment', hits: 3, visits: ['S1 D1'], killer: true },
    { ring: 'segment', hits: 3, visits: ['S1 S1'], killer: false },
    { ring: 'segment', hits: 3, visits: ['T1'], killer: true },
  ] as const)('$ring, $hits hit(s): $visits → $killer', ({ ring, hits, visits, killer }) => {
    const s = play(game(3, { ring, hitsToKiller: hits }), ...visits)
    expect(killerGame.view(s, []).seats[0].killer).toBe(killer)
  })

  it('a dart on someone else’s number does nothing before you are a killer', () => {
    const s = play(game(), 'D2 D3 D2')
    expect(s.lives).toEqual([3, 3, 3])
    expect(s.darts).toEqual([])
    expect(s.visits[0].darts.map(d => d.effect.kind)).toEqual(['none', 'none', 'none'])
  })

  it('counts the darts and visits it took', () => {
    const s = play(game(), 'M M M', 'M', 'M', 'S1 D1')
    const seat = killerGame.view(s, []).seats[0]
    expect(seat).toMatchObject({ killer: true, killerDarts: 5, armingVisits: 2 })
  })
})

describe('taking lives', () => {
  it('each hit on another player’s double takes a life', () => {
    const s = play(game(), 'D1 D2 D3')
    expect(s.lives).toEqual([3, 2, 2])
    expect(s.visits[0].darts.map(d => d.effect)).toEqual([
      { kind: 'arm', hits: 1, killer: true },
      { kind: 'hit', seat: 1, lives: 1, out: false },
      { kind: 'hit', seat: 2, lives: 1, out: false },
    ])
  })

  it('on the whole segment a treble takes three', () => {
    const s = play(game(3, { ring: 'segment' }), 'S1 T2 D3')
    expect(s.lives).toEqual([3, 0, 1])
    expect(s.places).toEqual([null, 3, null])
  })

  it.each([
    { ownHit: 'lose', lives: 2, kind: 'hit' },
    { ownHit: 'nothing', lives: 3, kind: 'none' },
  ] as const)('own double as a killer: $ownHit', ({ ownHit, lives, kind }) => {
    const s = play(game(3, { ownHit }), 'D1 D1')
    expect(s.lives[0]).toBe(lives)
    expect(s.visits[0].darts[1].effect.kind).toBe(kind)
  })

  it('healing restores lives up to the start, not past it', () => {
    let s = play(game(2, { ownHit: 'heal' }), 'M', 'D2 D1')
    expect(s.lives).toEqual([2, 3])
    s = play(s, 'D1 D1 D1')
    expect(s.lives).toEqual([3, 3])
    expect(s.visits.at(-1)!.darts.map(d => d.effect)).toEqual([
      { kind: 'arm', hits: 1, killer: true },
      { kind: 'heal', lives: 1 },
      { kind: 'heal', lives: 0 },
    ])
  })

  it('a killer who takes their own last life is out; the rest of the visit does nothing', () => {
    const s = play(game(3, { lives: 1 }), 'D1 D1 D2')
    expect(s.places).toEqual([3, null, null])
    expect(s.lives).toEqual([0, 1, 1])
    expect(s.currentPlayer).toBe(1)
  })
})

describe('going out and winning', () => {
  it('skips a seat that is out; its number takes nothing', () => {
    let s = play(game(3, { lives: 1 }), 'D1 D2')
    expect(s.places).toEqual([null, 3, null])
    expect(s.currentPlayer).toBe(2)
    s = play(s, 'M')
    expect(s).toMatchObject({ currentPlayer: 0, round: 2 })
    s = play(s, 'D2 D2')
    expect(s.visits.at(-1)!.darts.map(d => d.effect.kind)).toEqual(['none', 'none'])
  })

  it('the dart that leaves one player standing wins at once; places follow who went out last', () => {
    const s0 = game(4, { lives: 1 })
    let s = play(s0, 'D1 D2', 'M', 'M', 'M', 'D3 D1') // P1 out 4th, then P0 3rd (by P2)
    expect(s.places).toEqual([3, 4, null, null])
    s = play(s, 'D4') // P3 becomes a killer
    s = killerGame.onBoardEvent(killerGame.onBoardEvent(s, opened).state, dart('D4', 0)).state
    expect(s).toMatchObject({ phase: 'finished', winner: 2 })
    expect(placementsOf(s)).toEqual([3, 4, 1, 2])
    expect(s.visits.at(-1)).toMatchObject({ seat: 2, round: 3 })
    expect(s.darts.map(d => d.effect)).toEqual([{ kind: 'hit', seat: 3, lives: 1, out: true }])
    expect(killerGame.onBoardEvent(s, takeout).state).toBe(s)
    expect(killerGame.view(s, []).seats[3].outBy).toEqual({ seat: 2, round: 3, number: 4, multiplier: 2 })
  })

  it('two left and the thrower takes their own last life: the other wins', () => {
    const s = play(game(2, { lives: 1 }), 'D1 D1')
    expect(s).toMatchObject({ phase: 'finished', winner: 1 })
    expect(placementsOf(s)).toEqual([2, 1])
  })

  it('two players is a straight race', () => {
    const s = play(game(2), 'D1 D2 D2 D2')
    expect(s).toMatchObject({ phase: 'finished', winner: 0 })
    expect(killerGame.view(s, []).nextPlayer).toBeNull()
  })

  it('a forfeit ranks by lives, then by who went out last', () => {
    const s = play(game(4, { lives: 2 }), 'D1 D2 D2 D3', 'M') // P1 out, P2 on 1
    expect(killerGame.summarize(s, { totalDarts: [], totalVisits: [] }).map(r => r.placement)).toEqual([1, 4, 3, 1])
  })

  it('summarizes the seat stats', () => {
    const s = play(game(2), 'D1 D2 D1', 'M')
    expect(killerGame.summarize(s, { totalDarts: [], totalVisits: [] })[0].stats).toEqual({
      livesTaken: 1,
      livesLeft: 2,
      killer: 1,
      killerDarts: 1,
      ownLives: 1,
      dartsThrown: 3,
      visits: 1,
    })
  })
})

describe('view', () => {
  it('the next player skips seats that are out', () => {
    const s = play(game(3, { lives: 1 }), 'D1 D2')
    expect(killerGame.view(s, [])).toMatchObject({ currentPlayer: 2, nextPlayer: 0 })
  })
  it('who took whose lives', () => {
    const s = play(game(3), 'D1 D2 D3', 'D2 D1 D1')
    const seats = killerGame.view(s, []).seats
    expect(seats[0].taken).toEqual([0, 1, 1])
    expect(seats[1].taken).toEqual([2, 0, 0])
    expect(seats.map(t => t.livesTaken)).toEqual([2, 2, 0])
  })
})

describe('bots', () => {
  it('aim at their own double until they are a killer, then at the weakest player', () => {
    let s = game(3)
    expect(killerGame.botTarget!(s, 0, 0)).toEqual(pointFor('D1'))
    s = play(s, 'D1 D3')
    expect(killerGame.botTarget!(s, 0, 0)).toEqual(pointFor('D3'))
    expect(killerGame.botTarget!(s, 0, 3)).toBe('takeout')
  })
  it('aim at a free number in the draw', () => {
    const s = killerGame.init({ ...cfg, numbers: 'throw' }, players(2), seededRng(1))
    expect(killerGame.botTarget!(s, 0, 0)).toEqual(pointFor(`S${s.pool[0]}`))
  })
})

describe('through the engine', () => {
  const mod = killerModule as unknown as AnyGameModule
  const start = (): Session =>
    newSession({
      id: 'k1',
      ownerUserId: 'u0',
      boardId: null,
      module: mod,
      config: { ...cfg, lives: 1 },
      seats: ['A', 'B', 'C'].map((name, i) => ({
        name,
        userId: `u${i}`,
        controllerUserId: `u${i}`,
        boardId: null,
        boardName: null,
        bot: null,
      })),
      seed: 5,
      createdAt: new Date(0),
    })
  const view = (s: Session) => killerModule.view(s.currentState as any, [])
  const D = (n: number): UserAction => ({ type: 'add_dart', segment: { name: `D${n}`, number: n, bed: 'Double', multiplier: 2 } })
  const S = (n: number): UserAction => ({ type: 'add_dart', segment: { name: `S${n}`, number: n, bed: 'SingleOuter', multiplier: 1 } })

  function run(s: Session, actions: UserAction[], rows: LoggedInput[] = []): LoggedInput[] {
    actions.forEach((action, i) => {
      const at = new Date((rows.length + i + 1) * 1000)
      const input: GameInput = { source: 'user', action }
      applyInput(s, input, at)
      rows.push({ seq: rows.length, source: 'user', kind: action.type, data: action, created_at: at })
    })
    return rows
  }

  it('a corrected dart replays the open visit; undo takes it back; a replay gives the same state', () => {
    const s = start()
    const [a, b, c] = view(s).seats.map(x => x.number!)
    const rows = run(s, [D(a), S(b)])
    expect(view(s).seats[1].lives).toBe(1)
    run(s, [{ type: 'correct_dart', visitIndex: 1, segment: { name: `D${b}`, number: b, bed: 'Double', multiplier: 2 } }], rows)
    expect(view(s).seats[1]).toMatchObject({ lives: 0, out: true })
    run(s, [{ type: 'undo_dart' }], rows)
    expect(view(s).seats[1]).toMatchObject({ lives: 1, out: false })
    run(s, [D(c), { type: 'takeout' }], rows)
    expect(view(s).seats[2].out).toBe(true)
    expect(view(s).currentPlayer).toBe(1)

    const again = start()
    replay(again, rows, () => undefined)
    expect(again.committedState).toEqual(s.committedState)
  })
})
