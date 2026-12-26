import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { SessionEngine, type EngineStore } from '../session/engine.js'
import type { AnyGameModule, GameModule, Seat } from '../session/types.js'
import type { X01Game } from '../schema/game-ws.js'
import { x01Module } from '../games/x01.js'
import { atcModule } from '../games/atc.js'
import { games } from '../games/index.js'
import type { BotSpeed } from '../shared/botLevels.js'

// A bot throws fast unless a test says otherwise, so the games run in few timer steps
const seat = (
  name: string,
  controllerUserId: string,
  boardId: string | null,
  bot: { level: number; speed?: BotSpeed } | null = null,
): Seat => ({
  name,
  userId: bot ? null : controllerUserId,
  controllerUserId,
  boardId,
  boardName: boardId,
  bot: bot && { level: bot.level, speed: bot.speed ?? 'fast' },
})

function makeStore(): EngineStore {
  return {
    insertSession: vi.fn().mockResolvedValue(undefined),
    getActiveSessions: vi.fn().mockResolvedValue([]),
    getSessionEvents: vi.fn().mockResolvedValue([]),
    appendEvent: vi.fn().mockResolvedValue(undefined),
    insertDarts: vi.fn().mockResolvedValue(undefined),
    deleteDarts: vi.fn().mockResolvedValue(undefined),
    finishSession: vi.fn().mockResolvedValue(undefined),
    abortSession: vi.fn().mockResolvedValue(undefined),
    getAvatars: vi.fn().mockResolvedValue(new Map()),
    getBoardOwners: vi.fn().mockResolvedValue(new Map()),
  }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('bot scheduler', () => {
  it('a solo bot plays an entire leg to completion without any human input', async () => {
    const push = vi.fn()
    const engine = new SessionEngine(makeStore(), push)
    const { sessionId } = await engine.createWithSeats({
      ownerUserId: 'chris',
      gameId: 'x01',
      config: { ...x01Module.defaultConfig, startScore: 121 },
      seats: [seat('Bot Lvl 10', 'chris', null, { level: 10 })],
    })
    // Run every scheduled timer to completion, letting any promises they kick off resolve
    // between rounds, until the game is won or a generous number of rounds has passed (guards
    // against an infinite loop if something's wrong, without hanging the test suite)
    for (let i = 0; i < 500; i++) {
      const snap = engine.getSnapshot(sessionId)
      if (!snap || snap.status !== 'active') break
      await vi.advanceTimersByTimeAsync(5000)
    }
    const snap = engine.getSnapshot(sessionId)
    expect(snap?.status).toBe('finished')
  })

  it('a bot dart carries coords, so it renders at its actual landing spot (not a generic segment-center fallback)', async () => {
    const push = vi.fn()
    const engine = new SessionEngine(makeStore(), push)
    const { sessionId } = await engine.createWithSeats({
      ownerUserId: 'chris',
      gameId: 'x01',
      config: { ...x01Module.defaultConfig, startScore: 501 },
      seats: [seat('Bot Lvl 5', 'chris', null, { level: 5 })],
    })
    // Step in small increments and stop the instant the first dart lands (see the undo test
    // below for why a single big jump can race past this point).
    for (let i = 0; i < 20; i++) {
      const g = engine.getSnapshot(sessionId)?.game
      const darts = g && 'currentVisitDarts' in g ? g.currentVisitDarts : []
      if (darts.length > 0) {
        expect(darts[0]?.coords).toEqual({ x: expect.any(Number), y: expect.any(Number) })
        return
      }
      await vi.advanceTimersByTimeAsync(100)
    }
    throw new Error('bot never threw its first dart')
  })

  it('undoing a bot dart mid-visit does not get stuck, and the redo is a new dart (not a replay)', async () => {
    const push = vi.fn()
    const engine = new SessionEngine(makeStore(), push)
    const { sessionId } = await engine.createWithSeats({
      ownerUserId: 'chris',
      gameId: 'x01',
      config: { ...x01Module.defaultConfig, startScore: 501 },
      seats: [seat('Bot Lvl 5', 'chris', null, { level: 5 })],
    })
    const dartsIn = (): number => {
      const g = engine.getSnapshot(sessionId)?.game
      return g && 'currentVisitDarts' in g ? g.currentVisitDarts.length : 0
    }
    // Advance in small steps and stop the instant the bot's first dart lands — 'fast' speed
    // draws each delay from [400, 800]ms, so a single big jump (e.g. 1000ms) can race past
    // this point into the *next* dart too (two short draws easily sum under 1000ms); small
    // steps checked after each one catch the state at exactly one dart, deterministically.
    for (let i = 0; i < 20 && dartsIn() === 0; i++) await vi.advanceTimersByTimeAsync(100)
    expect(dartsIn()).toBe(1)

    // The host undoes it (same controllerUserId as the bot's seat: 'chris')
    await engine.onUserAction(sessionId, 'chris', { type: 'undo_dart' })
    expect(dartsIn()).toBe(0)

    // The bot throws again without getting stuck or double-scheduling
    for (let i = 0; i < 20 && dartsIn() === 0; i++) await vi.advanceTimersByTimeAsync(100)
    expect(dartsIn()).toBe(1)
  })

  it('aborting a session with a bot dart pending does not throw after abort', async () => {
    const push = vi.fn()
    const engine = new SessionEngine(makeStore(), push)
    const { sessionId } = await engine.createWithSeats({
      ownerUserId: 'chris',
      gameId: 'x01',
      config: x01Module.defaultConfig,
      // A slow bot: a long delay, so abort definitely happens first
      seats: [seat('Bot Lvl 1', 'chris', null, { level: 1, speed: 'slow' })],
    })
    // A dart really is pending: 'slow' schedules the bot's first dart 3000-4500ms out
    // (session creation's own push already scheduled it), and this is well short of that.
    await vi.advanceTimersByTimeAsync(500)
    await engine.deleteSession(sessionId, 'chris')
    await vi.advanceTimersByTimeAsync(10_000)
    // No crash, and the session stays gone
    expect(engine.getSession(sessionId)).toBeUndefined()
  })

  it('a bot in a bull off aims at the bull (not wherever X01 scoring would aim), and the bull off resolves', async () => {
    // The game's rng seed comes from Math.random (newSeed): pin it so the bot's throw is the same every run
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const push = vi.fn()
    const engine = new SessionEngine(makeStore(), push)
    const { sessionId } = await engine.createWithSeats({
      ownerUserId: 'chris',
      gameId: 'x01',
      config: { ...x01Module.defaultConfig, bullOff: 'wdc' },
      // With the seed pinned, the throw is fixed: aimed at the bull it lands within this radius,
      // while one aimed at treble 20 instead (the bug this regression test exists for) lands ~100mm out.
      seats: [{ ...seat('Bot Lvl 10', 'chris', null, { level: 10 }) }, { ...seat('Bot Lvl 10', 'chris', null, { level: 10 }) }],
    })
    expect((engine.getSnapshot(sessionId)!.game as X01Game).phase).toBe('bulloff')
    // One dart's worth of delay: just enough for the first bot's single bull-off throw to land
    await vi.advanceTimersByTimeAsync(1000)
    const midThrow = (engine.getSnapshot(sessionId)!.game as X01Game).bullOff?.throws[0]
    expect(midThrow).not.toBeNull()
    expect(midThrow?.mm ?? Infinity).toBeLessThan(60) // treble 20 is ~100mm+ out; the bull is 0
    for (let i = 0; i < 20; i++) {
      const phase = (engine.getSnapshot(sessionId)!.game as X01Game).phase
      if (phase !== 'bulloff') break
      await vi.advanceTimersByTimeAsync(5000)
    }
    expect((engine.getSnapshot(sessionId)!.game as X01Game).phase).toBe('game')
  })

  it('with a human seated, the bot leaves the bull-off countdown to the human (never starts the game early)', async () => {
    const engine = new SessionEngine(makeStore(), vi.fn())
    const { sessionId } = await engine.createWithSeats({
      ownerUserId: 'chris',
      gameId: 'x01',
      config: { ...x01Module.defaultConfig, bullOff: 'wdc' },
      seats: [seat('Chris', 'chris', null), seat('Bot Lvl 10', 'chris', null, { level: 10 })],
    })
    const game = () => engine.getSnapshot(sessionId)!.game as X01Game
    for (let i = 0; i < 400 && game().phase === 'bulloff' && !game().bullOff?.result; i++) {
      const s = engine.getSession(sessionId)!
      if (s.module.getCurrentPlayer(s.currentState) === 0) {
        const view = game().bullOff
        if (view && !view.throws[0]) {
          const bull = { name: 'D25', number: 25, bed: 'Double', multiplier: 2 } as const
          await engine.onUserAction(sessionId, 'chris', { type: 'add_dart', segment: bull })
        } else await engine.onUserAction(sessionId, 'chris', { type: 'takeout' })
      }
      await vi.advanceTimersByTimeAsync(100)
    }
    expect(game().bullOff?.result).toBeTruthy()
    await vi.advanceTimersByTimeAsync(30000)
    expect(game().phase).toBe('bulloff')
  })

  it('a bot seat in a game without botTarget never crashes session creation or push: the scheduler no-ops', async () => {
    const push = vi.fn()
    const engine = new SessionEngine(makeStore(), push)
    // The lobby only seats bots where supportsBots (see lobby/service.test.ts), but the scheduler
    // must defend itself too — a synchronous throw inside push() (called from createWithSeats
    // itself, here) must never happen regardless.
    games['atc-no-bots'] = { ...atcModule, botTarget: undefined }
    const { sessionId } = await engine
      .createWithSeats({
        ownerUserId: 'chris',
        gameId: 'atc-no-bots',
        config: atcModule.defaultConfig,
        seats: [seat('Bot Lvl 5', 'chris', null, { level: 5 })],
      })
      .finally(() => Reflect.deleteProperty(games, 'atc-no-bots'))
    expect(engine.getSnapshot(sessionId)?.status).toBe('active')
    // Plenty of time for the scheduler to have tried (and failed) to drive it, if it were going to
    await vi.advanceTimersByTimeAsync(20_000)
    expect(engine.getSnapshot(sessionId)?.status).toBe('active')
    // The game still works normally otherwise — nothing about the bot's presence broke it
    await engine.onUserAction(sessionId, 'chris', {
      type: 'add_dart',
      segment: { name: 'S20', number: 20, bed: 'Single', multiplier: 1 },
    })
    expect(engine.getSnapshot(sessionId)?.status).toBe('active')
  })

  it("a transient store failure during a bot's action never becomes an unhandled rejection, and the bot recovers", async () => {
    const push = vi.fn()
    const store = { ...makeStore(), appendEvent: vi.fn().mockRejectedValueOnce(new Error('db down')).mockResolvedValue(undefined) }
    const engine = new SessionEngine(store, push)
    const { sessionId } = await engine.createWithSeats({
      ownerUserId: 'chris',
      gameId: 'x01',
      config: { ...x01Module.defaultConfig, startScore: 121 },
      seats: [seat('Bot Lvl 10', 'chris', null, { level: 10 })],
    })
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    try {
      for (let i = 0; i < 500; i++) {
        const snap = engine.getSnapshot(sessionId)
        if (!snap || snap.status !== 'active') break
        await vi.advanceTimersByTimeAsync(5000)
      }
    } finally {
      process.off('unhandledRejection', unhandled)
    }
    expect(unhandled).not.toHaveBeenCalled()
    // The game still finished: the bot wasn't permanently stuck after the one failed attempt
    expect(engine.getSnapshot(sessionId)?.status).toBe('finished')
  })

  it('a warn that itself throws inside the failure handler never becomes an unhandled rejection either', async () => {
    const push = vi.fn()
    const store = { ...makeStore(), appendEvent: vi.fn().mockRejectedValueOnce(new Error('db down')).mockResolvedValue(undefined) }
    // The logger itself fails on this call — the scenario the reviewer demonstrated: without a
    // try/catch around the catch body, this throw becomes a second unhandled rejection, the
    // exact class of crash the outer catch was added to prevent, just one layer deeper.
    const warn = vi.fn(() => {
      throw new Error('logger down too')
    })
    const engine = new SessionEngine(store, push, warn)
    await engine.createWithSeats({
      ownerUserId: 'chris',
      gameId: 'x01',
      config: { ...x01Module.defaultConfig, startScore: 121 },
      seats: [seat('Bot Lvl 10', 'chris', null, { level: 10 })],
    })
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    try {
      // Enough time for the bot's first (failing) action attempt to run; the retry it would
      // normally schedule never happens here since the throwing warn aborts before reaching
      // it, but nothing must crash as a result.
      await vi.advanceTimersByTimeAsync(5000)
    } finally {
      process.off('unhandledRejection', unhandled)
    }
    expect(warn).toHaveBeenCalled()
    expect(unhandled).not.toHaveBeenCalled()
  })

  it('a bot under double-in aims at a double (not T20) until it opens, and the leg still finishes', async () => {
    const push = vi.fn()
    const engine = new SessionEngine(makeStore(), push)
    const { sessionId } = await engine.createWithSeats({
      ownerUserId: 'chris',
      gameId: 'x01',
      // A tight bot (level 10) at a low start score: before the fix this never opens (it
      // always aimed at T20, which never counts under double-in) and the leg runs out the
      // clock at maxRounds with the bot stuck on its starting score.
      config: { ...x01Module.defaultConfig, startScore: 41, inMode: 'double', outMode: 'double' },
      seats: [seat('Bot Lvl 10', 'chris', null, { level: 10 })],
    })
    for (let i = 0; i < 500; i++) {
      const snap = engine.getSnapshot(sessionId)
      if (!snap || snap.status !== 'active') break
      await vi.advanceTimersByTimeAsync(5000)
    }
    const snap = engine.getSnapshot(sessionId)
    expect(snap?.status).toBe('finished')
    // A round-limit timeout (the bug: never opening, so every leg runs out the clock) finishes
    // with the leg count unchanged (0); actually checking out legs (firstTo, default 3) proves
    // it opened and played normally instead.
    expect((snap?.game as X01Game).legs[0]).toBeGreaterThan(0)
    expect((snap?.game as X01Game).winner).toBe(0)
  })

  it('a game with two bots and no human plays to completion', async () => {
    const push = vi.fn()
    const engine = new SessionEngine(makeStore(), push)
    const { sessionId } = await engine.createWithSeats({
      ownerUserId: 'chris',
      gameId: 'x01',
      config: { ...x01Module.defaultConfig, startScore: 121 },
      seats: [{ ...seat('Bot Lvl 8', 'chris', null, { level: 8 }) }, { ...seat('Bot Lvl 3', 'chris', null, { level: 3 }) }],
    })
    for (let i = 0; i < 1000; i++) {
      const snap = engine.getSnapshot(sessionId)
      if (!snap || snap.status !== 'active') break
      await vi.advanceTimersByTimeAsync(5000)
    }
    expect(engine.getSnapshot(sessionId)?.status).toBe('finished')
  })
})

describe('bot scheduler: the classic modes', () => {
  it.each(['atc', 'p121', 'catch40', 'hilo', 'shanghai', 'bobs27', 'soccer'])('two bots play a game of %s to its end', async gameId => {
    // The game's rng seed comes from Math.random (newSeed): pin it so the game is the same every run
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const engine = new SessionEngine(makeStore(), vi.fn())
    const { sessionId } = await engine.createWithSeats({
      ownerUserId: 'chris',
      gameId,
      config: { ...games[gameId]?.defaultConfig },
      seats: [seat('Bot Lvl 12', 'chris', null, { level: 12 }), seat('Bot Lvl 6', 'chris', null, { level: 6 })],
    })
    for (let i = 0; i < 3000 && engine.getSnapshot(sessionId)?.status === 'active'; i++) await vi.advanceTimersByTimeAsync(5000)
    expect(engine.getSnapshot(sessionId)?.status).toBe('finished')
  })

  it('paces each bot by its own speed: a fast and a slow bot in one game', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const engine = new SessionEngine(makeStore(), vi.fn())
    const { sessionId } = await engine.createWithSeats({
      ownerUserId: 'chris',
      gameId: 'x01',
      config: x01Module.defaultConfig,
      seats: [seat('Fast', 'chris', null, { level: 10, speed: 'fast' }), seat('Slow', 'chris', null, { level: 10, speed: 'slow' })],
    })
    const game = () => engine.getSnapshot(sessionId)?.game as X01Game
    // The fast bot's visit: three darts and the takeout, each at most 0.8 s apart
    for (let i = 0; i < 40 && game().currentPlayer === 0; i++) await vi.advanceTimersByTimeAsync(100)
    expect(game().currentPlayer).toBe(1)
    // The slow bot waits 3 to 4.5 s before each dart
    await vi.advanceTimersByTimeAsync(2900)
    expect(game().currentVisitDarts).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1700)
    expect(game().currentVisitDarts).toHaveLength(1)
  })
})

describe('bot scheduler: genericity (a module the scheduler has never heard of)', () => {
  type FakeState = { currentPlayer: number; dartsThisVisit: number; visitsWon: number; winner: number | null }
  // Only what every view has: no visitLocked (its visits never lock)
  type FakeView = { winner: number | null }

  // A game the scheduler has no built-in knowledge of, with rules that look nothing like
  // X01's (no scores, no checkout, no bull, no treble 20): win after two visits of three
  // darts each. Its botTarget always aims at the same fixed point, never reaching for X01's
  // pickTarget/checkoutHint or any other scoring logic — if the scheduler only drives this
  // correctly by accident of some leftover X01 assumption, this test is the one that catches
  // it (it would fail if scheduler.ts ever re-narrowed to `session.module.id === 'x01'`, or
  // read X01-shaped view fields like `scores`/`opened` that this module's view doesn't have).
  const fakeModule: GameModule<FakeState, Record<string, never>, FakeView, 'fake-bot-game'> = {
    id: 'fake-bot-game',
    version: 1,
    defaultConfig: {},
    init: () => ({ currentPlayer: 0, dartsThisVisit: 0, visitsWon: 0, winner: null }),
    getCurrentPlayer: s => s.currentPlayer,
    onBoardEvent: (s, e) => {
      if (e.kind === 'dart.detected') return { state: { ...s, dartsThisVisit: s.dartsThisVisit + 1 } }
      if (e.kind === 'takeout.finished') {
        const visitsWon = s.visitsWon + 1
        return { state: { ...s, dartsThisVisit: 0, visitsWon, winner: visitsWon >= 2 ? 0 : null } }
      }
      return { state: s }
    },
    onUserAction: s => ({ state: s }),
    view: s => ({ winner: s.winner }),
    summarize: () => [{ placement: 1, stats: {} }],
    detail: () => ({}),
    // Trivial and deterministic: always the same fixed point until three darts are in, then
    // takeout. Nothing like X01's checkout-hint/treble-20 aiming.
    botTarget: (_s, _seatIndex, dartsThrown) => (dartsThrown >= 3 ? 'takeout' : { x: 10, y: 10 }),
  }

  // Registered only for this describe block, exactly like a real game would be registered in
  // games/index.ts — but this one never is, which is the point: it's not one of the two real
  // modules the lobby guard (supportsBots) or the frontend know about, only something this
  // test wires in directly to drive the scheduler through the real engine.
  beforeEach(() => {
    games['fake-bot-game'] = fakeModule as unknown as AnyGameModule
  })
  afterEach(() => {
    Reflect.deleteProperty(games, 'fake-bot-game')
  })

  it("holds a visit's first dart until the screen has played the last input (botWait), then paces as usual", async () => {
    games['fake-bot-game'] = { ...fakeModule, botWait: (st: FakeState) => (st.dartsThisVisit === 0 ? 5000 : 0) } as unknown as AnyGameModule
    // The game's rng seed comes from Math.random (newSeed): pin it so the pace is the same every run
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const engine = new SessionEngine(makeStore(), vi.fn())
    const { sessionId } = await engine.createWithSeats({
      ownerUserId: 'chris',
      gameId: 'fake-bot-game',
      config: {},
      seats: [seat('Bot', 'chris', null, { level: 5 })],
    })
    const darts = () => engine.getSession(sessionId)?.totalDarts[0]
    await vi.advanceTimersByTimeAsync(4900)
    expect(darts()).toBe(0)
    // A fast bot throws within 0.8 s after the wait, and the visit's next darts don't wait again;
    // the next visit's first dart waits once more
    await vi.advanceTimersByTimeAsync(900)
    expect(darts()).toBeGreaterThanOrEqual(1)
    await vi.advanceTimersByTimeAsync(1600)
    expect(darts()).toBe(3)
    await vi.advanceTimersByTimeAsync(4000)
    expect(darts()).toBe(3)
  })

  it('drives a bot seat purely through botTarget, with no game-specific knowledge', async () => {
    const push = vi.fn()
    const engine = new SessionEngine(makeStore(), push)
    const { sessionId } = await engine.createWithSeats({
      ownerUserId: 'chris',
      gameId: 'fake-bot-game',
      config: {},
      seats: [seat('Bot', 'chris', null, { level: 5 })],
    })
    for (let i = 0; i < 200; i++) {
      const snap = engine.getSnapshot(sessionId)
      if (!snap || snap.status !== 'active') break
      await vi.advanceTimersByTimeAsync(5000)
    }
    const session = engine.getSession(sessionId)
    expect(engine.getSnapshot(sessionId)?.status).toBe('finished')
    // Proves the fake module's own (non-X01) win condition actually ran to completion, not
    // some accidental pass-through.
    expect((session?.committedState as FakeState | undefined)?.visitsWon).toBe(2)
  })
})
