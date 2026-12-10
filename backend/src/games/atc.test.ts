import { describe, it, expect } from 'vitest'
import { BULL, pointFor } from '../bots/accuracy.js'
import { atcModule, buildSequence, configMeta } from './atc.js'
import type { ATCConfig, ATCState } from './atc.js'
import type { BoardEvent, Player } from '../session/types.js'
import { seededRng } from '../session/rng.js'

const players: Player[] = [{ name: 'Alice' }, { name: 'Bob' }]
const defaultCfg: ATCConfig = {
  throwAgainOnAllHit: false,
  finishOn: 'single_bull',
  multiplierAdvances: false,
  order: 'asc',
  botSpeed: 'normal',
}

function makeState(overrides: Partial<ATCState> = {}): ATCState {
  const cfg = overrides.cfg ?? defaultCfg
  const sequence = overrides.sequence ?? buildSequence(cfg)
  return {
    sequence,
    targets: [1, 1],
    currentPlayer: 0,
    winner: null,
    cfg,
    playerCount: 2,
    currentVisitHits: [],
    version: atcModule.version,
    ...overrides,
  }
}

function dartEvent(number: number, bed: string, multiplier: number, index = 0): BoardEvent {
  return {
    kind: 'dart.detected',
    data: {
      visit_id: 'v1',
      index,
      dart: { segment: { name: '', number, bed, multiplier }, score: number * multiplier },
      source_seq: 1,
    } as any,
  }
}

describe('buildSequence', () => {
  it('asc order produces 1–20 then 21 for single_bull', () => {
    const seq = buildSequence({ ...defaultCfg, order: 'asc', finishOn: 'single_bull' })
    expect(seq).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21])
  })

  it('desc order produces 20–1 then 21 for single_bull', () => {
    const seq = buildSequence({ ...defaultCfg, order: 'desc', finishOn: 'single_bull' })
    expect(seq).toEqual([20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 21])
  })

  it('asc finishOn twenty ends at 20, no bull', () => {
    const seq = buildSequence({ ...defaultCfg, order: 'asc', finishOn: 'twenty' })
    expect(seq).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20])
  })

  it('asc finishOn bull ends at 22', () => {
    const seq = buildSequence({ ...defaultCfg, order: 'asc', finishOn: 'bull' })
    expect(seq.at(-1)).toBe(22)
    expect(seq.slice(0, -1)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20])
  })

  it('random order has same elements as asc, in different order', () => {
    const seq = buildSequence({ ...defaultCfg, order: 'random', finishOn: 'twenty' })
    expect(seq.slice().sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20])
  })
})

describe('init', () => {
  it('starts all players at first sequence element', () => {
    const s = atcModule.init(defaultCfg, players)
    expect(s.targets).toEqual([1, 1])
    expect(s.currentPlayer).toBe(0)
    expect(s.winner).toBeNull()
  })

  it('desc: starts all players at first sequence element (20)', () => {
    const s = atcModule.init({ ...defaultCfg, order: 'desc' }, players)
    expect(s.targets).toEqual([20, 20])
    expect(s.sequence[0]).toBe(20)
  })

  it('default finishOn is single_bull so sequence ends with 21', () => {
    const s = atcModule.init(defaultCfg, players)
    expect(s.sequence.at(-1)).toBe(21)
  })
})

describe('onBoardEvent dart.detected', () => {
  it('advances target on hit', () => {
    const s = makeState({ targets: [5, 1] })
    const { state } = atcModule.onBoardEvent(s, dartEvent(5, 'SingleOuter', 1))
    expect(state.targets[0]).toBe(6)
    expect(state.winner).toBeNull()
  })

  it('does not advance on miss', () => {
    const s = makeState({ targets: [5, 1] })
    const { state } = atcModule.onBoardEvent(s, dartEvent(7, 'SingleOuter', 1))
    expect(state.targets[0]).toBe(5)
    expect(state.currentVisitHits).toEqual([false])
  })

  it('sets winner when target exceeds sequence (twenty)', () => {
    const cfg: ATCConfig = { ...defaultCfg, finishOn: 'twenty' }
    const s = makeState({ cfg, targets: [20, 1] })
    const { state } = atcModule.onBoardEvent(s, dartEvent(20, 'SingleInner', 1))
    expect(state.winner).toBe(0)
  })

  it('bounce-out (multiplier 0) does not advance', () => {
    const s = makeState({ targets: [5, 1] })
    const { state } = atcModule.onBoardEvent(s, dartEvent(5, 'Outside', 0))
    expect(state.targets[0]).toBe(5)
    expect(state.currentVisitHits).toEqual([false])
  })
})

describe('onBoardEvent visit.opened', () => {
  it('clears the visit hits', () => {
    const s = makeState({ currentVisitHits: [true, false] })
    const { state } = atcModule.onBoardEvent(s, { kind: 'visit.opened', data: { visit_id: 'v2' } })
    expect(state.currentVisitHits).toEqual([])
  })
})

describe('onBoardEvent takeout.finished', () => {
  it('advances currentPlayer', () => {
    const s = makeState({ currentPlayer: 0 })
    const { state } = atcModule.onBoardEvent(s, { kind: 'takeout.finished', data: {} })
    expect(state.currentPlayer).toBe(1)
  })

  it('wraps back to player 0', () => {
    const s = makeState({ currentPlayer: 1 })
    const { state } = atcModule.onBoardEvent(s, { kind: 'takeout.finished', data: {} })
    expect(state.currentPlayer).toBe(0)
  })

  it('does nothing when winner is set', () => {
    const s = makeState({ winner: 0, currentPlayer: 0 })
    const { state } = atcModule.onBoardEvent(s, { kind: 'takeout.finished', data: {} })
    expect(state.currentPlayer).toBe(0)
  })

  it('throwAgainOnAllHit: does not advance when all darts hit', () => {
    const s = makeState({ cfg: { ...defaultCfg, throwAgainOnAllHit: true }, currentVisitHits: [true, true, true], currentPlayer: 0 })
    const { state } = atcModule.onBoardEvent(s, { kind: 'takeout.finished', data: {} })
    expect(state.currentPlayer).toBe(0)
  })

  it('names who throws next: the same player after three hits with throwAgainOnAllHit, else the next seat', () => {
    const cfg = { ...defaultCfg, throwAgainOnAllHit: true }
    expect(atcModule.view(makeState({ cfg, currentVisitHits: [true, true, true], currentPlayer: 0 }), players).nextPlayer).toBe(0)
    expect(atcModule.view(makeState({ cfg, currentVisitHits: [true, false, true], currentPlayer: 0 }), players).nextPlayer).toBe(1)
    expect(atcModule.view(makeState({ cfg: defaultCfg, currentVisitHits: [true, true, true], currentPlayer: 1 }), players).nextPlayer).toBe(
      0,
    )
    expect(atcModule.view(makeState({ cfg, currentVisitHits: [true, true, true], winner: 0 }), players).nextPlayer).toBeNull()
  })

  it('throwAgainOnAllHit: advances when fewer than 3 darts were seen, even if they all hit', () => {
    // One hit, two bounce-outs the board never saw
    let s = makeState({ cfg: { ...defaultCfg, throwAgainOnAllHit: true }, currentPlayer: 0 })
    s = atcModule.onBoardEvent(s, { kind: 'visit.opened', data: { visit_id: 'v1' } }).state
    s = atcModule.onBoardEvent(s, dartEvent(1, 'SingleOuter', 1)).state
    s = atcModule.onBoardEvent(s, { kind: 'takeout.finished', data: {} }).state
    expect(s.currentPlayer).toBe(1)
  })

  it('throwAgainOnAllHit at win: session ends, no extra throw granted', () => {
    const s = makeState({
      cfg: { ...defaultCfg, throwAgainOnAllHit: true },
      currentVisitHits: [true, true, true],
      winner: 0,
      currentPlayer: 0,
    })
    const { state } = atcModule.onBoardEvent(s, { kind: 'takeout.finished', data: {} })
    expect(state.currentPlayer).toBe(0)
    expect(state.winner).toBe(0)
  })
})

describe('onBoardEvent visit.cleared', () => {
  it('advances currentPlayer', () => {
    const { state } = atcModule.onBoardEvent(makeState({ currentPlayer: 0 }), { kind: 'visit.cleared', data: {} })
    expect(state.currentPlayer).toBe(1)
  })

  it('a Reset after the winning dart keeps the turn', () => {
    const { state } = atcModule.onBoardEvent(makeState({ winner: 0, currentPlayer: 0 }), { kind: 'visit.cleared', data: {} })
    expect(state.currentPlayer).toBe(0)
  })
})

describe('multiplierAdvances', () => {
  it('triple on target advances by 3 (finishOn twenty)', () => {
    const cfg: ATCConfig = { ...defaultCfg, multiplierAdvances: true, finishOn: 'twenty' }
    const s = makeState({ cfg, targets: [5, 1] })
    const { state } = atcModule.onBoardEvent(s, dartEvent(5, 'Triple', 3))
    expect(state.targets[0]).toBe(8)
  })

  // #343: a triple walks the target list, and after 20 comes the bull
  it('triple on 18 moves on to the bull (finishOn single_bull)', () => {
    const cfg: ATCConfig = { ...defaultCfg, multiplierAdvances: true, finishOn: 'single_bull' }
    const s = makeState({ cfg, targets: [18, 1] })
    const { state } = atcModule.onBoardEvent(s, dartEvent(18, 'Triple', 3))
    expect(state.targets[0]).toBe(21)
    expect(state.winner).toBeNull()
  })

  it('triple on 18 moves on to the bull (finishOn bull)', () => {
    const cfg: ATCConfig = { ...defaultCfg, multiplierAdvances: true, finishOn: 'bull' }
    const s = makeState({ cfg, targets: [18, 1] })
    const { state } = atcModule.onBoardEvent(s, dartEvent(18, 'Triple', 3))
    expect(state.targets[0]).toBe(22)
  })

  it('double on 18 moves two targets, to 20', () => {
    const cfg: ATCConfig = { ...defaultCfg, multiplierAdvances: true, finishOn: 'single_bull' }
    const s = makeState({ cfg, targets: [18, 1] })
    const { state } = atcModule.onBoardEvent(s, dartEvent(18, 'Double', 2))
    expect(state.targets[0]).toBe(20)
  })

  it('a multiplier past the bull stops on it: the bull has to be hit on its own', () => {
    const cfg: ATCConfig = { ...defaultCfg, multiplierAdvances: true, finishOn: 'bull' }
    for (const [from, mult, bed] of [
      [19, 3, 'Triple'],
      [19, 2, 'Double'],
      [20, 3, 'Triple'],
    ] as const) {
      const { state } = atcModule.onBoardEvent(makeState({ cfg, targets: [from, 1] }), dartEvent(from, bed, mult))
      expect(state.targets[0]).toBe(22)
      expect(state.winner).toBeNull()
    }
  })

  it('a multiplier past 20 wins when 20 is the last target', () => {
    const cfg: ATCConfig = { ...defaultCfg, multiplierAdvances: true, finishOn: 'twenty' }
    const { state } = atcModule.onBoardEvent(makeState({ cfg, targets: [19, 1] }), dartEvent(19, 'Triple', 3))
    expect(state.winner).toBe(0)
  })

  it('random: a triple walks the shuffled order into the bull', () => {
    const cfg: ATCConfig = { ...defaultCfg, multiplierAdvances: true, order: 'random', finishOn: 'single_bull' }
    const sequence = buildSequence(cfg, seededRng(7))
    const from = sequence[17]
    const { state } = atcModule.onBoardEvent(makeState({ cfg, sequence, targets: [from, 1] }), dartEvent(from, 'Triple', 3))
    expect(state.targets[0]).toBe(21)
  })

  it('a version 1 game replays with the old stop on the number before the bull', () => {
    const cfg: ATCConfig = { ...defaultCfg, multiplierAdvances: true, finishOn: 'single_bull' }
    const s = atcModule.init(cfg, players, undefined, 1)
    const { state } = atcModule.onBoardEvent({ ...s, targets: [18, 1] }, dartEvent(18, 'Triple', 3))
    expect(state.targets[0]).toBe(20)
  })

  it('from last number before bull, advances to bull checkpoint (finishOn single_bull)', () => {
    const cfg: ATCConfig = { ...defaultCfg, multiplierAdvances: true, finishOn: 'single_bull' }
    const s = makeState({ cfg, targets: [20, 1] })
    const { state } = atcModule.onBoardEvent(s, dartEvent(20, 'Triple', 3))
    expect(state.targets[0]).toBe(21)
  })

  it('desc: triple on target 18 advances by 3 steps (to 15)', () => {
    const cfg: ATCConfig = { ...defaultCfg, multiplierAdvances: true, order: 'desc', finishOn: 'twenty' }
    const s = makeState({ cfg, targets: [18, 20] })
    const { state } = atcModule.onBoardEvent(s, dartEvent(18, 'Triple', 3))
    expect(state.targets[0]).toBe(15)
  })

  it('desc: triple on 3 moves on to the bull after 1 (finishOn single_bull)', () => {
    const cfg: ATCConfig = { ...defaultCfg, multiplierAdvances: true, order: 'desc', finishOn: 'single_bull' }
    const s = makeState({ cfg, targets: [3, 20] })
    const { state } = atcModule.onBoardEvent(s, dartEvent(3, 'Triple', 3))
    expect(state.targets[0]).toBe(21)
  })
})

describe('finishOn twenty in any order', () => {
  for (const order of ['desc', 'random'] as const) {
    it(`${order}: hitting the last number wins`, () => {
      const cfg: ATCConfig = { ...defaultCfg, order, finishOn: 'twenty' }
      const sequence = buildSequence(cfg, seededRng(3))
      const last = sequence[sequence.length - 1]
      const { state } = atcModule.onBoardEvent(makeState({ cfg, sequence, targets: [last, 1] }), dartEvent(last, 'Single', 1))
      expect(state.winner).toBe(0)
      expect(sequence).not.toContain(state.targets[0])
    })
  }
})

describe('finishOn single_bull', () => {
  it('target 21 hit by single bull (25) advances to win', () => {
    const cfg: ATCConfig = { ...defaultCfg, finishOn: 'single_bull' }
    const s = makeState({ cfg, targets: [21, 1] })
    const { state } = atcModule.onBoardEvent(s, {
      kind: 'dart.detected',
      data: {
        visit_id: 'v1',
        index: 0,
        dart: { segment: { name: '25', number: 25, bed: 'Single', multiplier: 1 }, score: 25 },
        source_seq: 1,
      } as any,
    })
    expect(state.winner).toBe(0)
  })

  it('target 21 hit by double bull (50) also wins', () => {
    const cfg: ATCConfig = { ...defaultCfg, finishOn: 'single_bull' }
    const s = makeState({ cfg, targets: [21, 1] })
    const { state } = atcModule.onBoardEvent(s, {
      kind: 'dart.detected',
      data: {
        visit_id: 'v1',
        index: 0,
        dart: { segment: { name: '50', number: 50, bed: 'Double', multiplier: 2 }, score: 50 },
        source_seq: 1,
      } as any,
    })
    expect(state.winner).toBe(0)
  })
})

describe('finishOn bull', () => {
  it('from last number 20 advances to 22 (bull checkpoint)', () => {
    const cfg: ATCConfig = { ...defaultCfg, finishOn: 'bull' }
    const s = makeState({ cfg, targets: [20, 1] })
    const { state } = atcModule.onBoardEvent(s, dartEvent(20, 'SingleInner', 1))
    expect(state.targets[0]).toBe(22)
  })

  it('target 22 hit by double bull (50) wins', () => {
    const cfg: ATCConfig = { ...defaultCfg, finishOn: 'bull' }
    const s = makeState({ cfg, targets: [22, 1] })
    const { state } = atcModule.onBoardEvent(s, {
      kind: 'dart.detected',
      data: {
        visit_id: 'v1',
        index: 0,
        dart: { segment: { name: '50', number: 50, bed: 'Double', multiplier: 2 }, score: 50 },
        source_seq: 1,
      } as any,
    })
    expect(state.winner).toBe(0)
  })

  it('target 22: single bull (25) does not win', () => {
    const cfg: ATCConfig = { ...defaultCfg, finishOn: 'bull' }
    const s = makeState({ cfg, targets: [22, 1] })
    const { state } = atcModule.onBoardEvent(s, {
      kind: 'dart.detected',
      data: {
        visit_id: 'v1',
        index: 0,
        dart: { segment: { name: '25', number: 25, bed: 'Single', multiplier: 1 }, score: 25 },
        source_seq: 1,
      } as any,
    })
    expect(state.targets[0]).toBe(22)
    expect(state.winner).toBeNull()
  })
})

describe('visit.cleared', () => {
  it('advances currentPlayer without scoring', () => {
    const s = makeState({ targets: [5, 1], currentPlayer: 0 })
    const { state } = atcModule.onBoardEvent(s, { kind: 'visit.cleared', data: {} })
    expect(state.currentPlayer).toBe(1)
    expect(state.targets[0]).toBe(5)
  })
})

describe('view', () => {
  it('returns targets, sequence, currentPlayer, winner', () => {
    const s = makeState({ targets: [3, 7], winner: null, currentPlayer: 1 })
    const v = atcModule.view(s, players)
    expect(v.targets).toEqual([3, 7])
    expect(v.sequence).toBeDefined()
    expect(v.currentPlayer).toBe(1)
    expect(v.winner).toBeNull()
  })
})

describe('random order', () => {
  const cfg = {
    throwAgainOnAllHit: false,
    finishOn: 'single_bull',
    multiplierAdvances: false,
    order: 'random',
    botSpeed: 'normal',
  } as const

  it('shuffles the same way for the same seed', () => {
    const a = atcModule.init(cfg, [{ name: 'A' }], seededRng(42))
    const b = atcModule.init(cfg, [{ name: 'A' }], seededRng(42))
    expect(a.sequence).toEqual(b.sequence)
    expect(a.sequence).not.toEqual(buildSequence({ ...cfg, order: 'asc' }))
    expect([...a.sequence].sort((x, y) => x - y)).toEqual(buildSequence({ ...cfg, order: 'asc' }))
  })
})

describe('validate', () => {
  it('passes the defaults and a config saved before an option existed', () => {
    expect(atcModule.validate!(atcModule.defaultConfig, [{ name: 'A' }])).toBeNull()
    expect(atcModule.validate!({ order: 'desc' } as ATCConfig, [{ name: 'A' }])).toBeNull()
  })
  it('refuses a value that is not one of its options', () => {
    const bad = { ...atcModule.defaultConfig, order: 'sideways' as ATCConfig['order'] }
    expect(atcModule.validate!(bad, [{ name: 'A' }])).toBe(`Unknown ${configMeta.order.label.toLowerCase()}`)
    expect(atcModule.validate!({ ...atcModule.defaultConfig, throwAgainOnAllHit: 1 as unknown as boolean }, [{ name: 'A' }])).not.toBeNull()
  })
})

describe('atc botTarget', () => {
  const s = atcModule.init(defaultCfg, [{ name: 'A' }, { name: 'B' }])

  it("aims at the current number's treble, and at the bull for either bull target", () => {
    expect(atcModule.botTarget!({ ...s, targets: [5, 1] }, 0, 0)).toEqual(pointFor('T5'))
    expect(atcModule.botTarget!({ ...s, targets: [5, 21] }, 1, 1)).toEqual(BULL)
    expect(atcModule.botTarget!({ ...s, targets: [22, 1] }, 0, 2)).toEqual(BULL)
  })

  it('takes out after three darts or once the game is won', () => {
    expect(atcModule.botTarget!(s, 0, 3)).toBe('takeout')
    expect(atcModule.botTarget!({ ...s, winner: 0 }, 0, 1)).toBe('takeout')
  })
})
