import { describe, it, expect, vi } from 'vitest'
// The 2019-09 build: game-ws-v1.json uses unevaluatedProperties, which the default draft-07 Ajv ignores
import { Ajv2019 } from 'ajv/dist/2019.js'
import addFormatsModule from 'ajv-formats'
import wsSchema from '../schema/game-ws-v1.deref.json' with { type: 'json' }
import { SessionEngine, type EngineStore } from './engine.js'
import { x01Module } from '../games/x01.js'
import { atcModule } from '../games/atc.js'
import { minigolfModule } from '../games/minigolf.js'
import { p121Module } from '../games/p121.js'
import { hiloModule } from '../games/hilo.js'
import { cricketModule } from '../games/cricket.js'
import { SnapshotSchema } from '../schema/zod.js'
import { gameList } from '../games/index.js'

// ajv-formats is CommonJS: under NodeNext, TypeScript types its default import as the
// module object, whose `default` is the plugin (at runtime module.exports.default is the
// plugin itself too).
const addFormats = addFormatsModule.default

const ajv = new Ajv2019({ strict: false, allErrors: true })
addFormats(ajv)
const validate = ajv.compile(wsSchema.$defs.Snapshot)

function engine() {
  const store: EngineStore = {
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
  return new SessionEngine(store, vi.fn())
}
const players = [{ name: 'Alice' }, { name: 'Bob' }]
const dart = (r: number) => ({
  visit_id: 'v',
  index: 0,
  source_seq: 1,
  dart: { segment: { name: 'S20', number: 20, bed: 'SingleInner', multiplier: 1 }, score: 20, polar: { r, theta_deg: 90 } },
})

async function play(e: SessionEngine, ...events: [string, unknown][]) {
  for (const [kind, data] of events) await e.onBridgeEvent('board-1', kind, data)
}

function expectValid(snap: unknown) {
  const ok = validate(snap)
  expect(ok, ajv.errorsText(validate.errors)).toBe(true)
}

describe('snapshots match schema/game-ws-v1.json', () => {
  // Every registered game, so a new one is checked without a case of its own here.
  // Minigolf plays the built-in test course (no database).
  const configFor = (id: string): Record<string, unknown> => (id === 'minigolf' ? { course: 'test' } : {})
  // A mission is played alone
  const seatsFor = (id: string) => (id === 'mission' ? players.slice(0, 1) : players)
  it.each(gameList.map(m => [m.id, m] as const))('%s, fresh and after a visit', async (id, mod) => {
    const e = engine()
    const { sessionId } = await e.create('u1', 'board-1', id, { ...mod.defaultConfig, ...configFor(id) }, seatsFor(id))
    expectValid(e.getSnapshot(sessionId))
    const onBoard = { ...dart(0.3), dart: { ...dart(0.3).dart, coords: { x: 0, y: 0.3 } } }
    await play(e, ['visit.opened', { visit_id: 'v' }], ['dart.detected', onBoard])
    expectValid(e.getSnapshot(sessionId))
    await play(e, ['takeout.finished', {}])
    const after = e.getSnapshot(sessionId)
    expectValid(after)
    expect(SnapshotSchema.safeParse(after).success).toBe(true)
  })

  // The envelope is one shared SnapshotBase: the per-game branches must still reject what doesn't belong
  it('stays strict: an unknown field, a missing shared field or another game under this gameId is refused', async () => {
    const e = engine()
    const { sessionId } = await e.create('u1', 'board-1', 'x01', x01Module.defaultConfig, players)
    const snap = e.getSnapshot(sessionId)
    const other = engine()
    const atc = other.getSnapshot((await other.create('u1', 'board-1', 'atc', atcModule.defaultConfig, players)).sessionId)
    expectValid(snap)
    expect(validate({ ...snap, surprise: 1 })).toBe(false)
    const { seats: _seats, ...noSeats } = snap ?? {}
    expect(validate(noSeats)).toBe(false)
    expect(validate({ ...snap, gameId: 'atc' })).toBe(false)
    expect(validate({ ...snap, game: atc?.game })).toBe(false)
    // The browser's zod stays a tolerant reader: an unknown field is dropped, not refused
    const parsed = SnapshotSchema.safeParse({ ...snap, surprise: 1 })
    expect(parsed.success && !('surprise' in parsed.data)).toBe(true)
  })

  it('ATC, fresh and mid-visit', async () => {
    const e = engine()
    const { sessionId } = await e.create('u1', 'board-1', 'atc', atcModule.defaultConfig, players)
    expectValid(e.getSnapshot(sessionId))
    await play(e, ['visit.opened', { visit_id: 'v' }], ['dart.detected', dart(0.3)])
    expectValid(e.getSnapshot(sessionId))
  })

  it('Minigolf, mid-visit and after a stroke; manual darts need a spot on the board', async () => {
    const e = engine()
    const { sessionId } = await e.create('u1', 'board-1', 'minigolf', { ...minigolfModule.defaultConfig, course: 'test' }, players)
    expectValid(e.getSnapshot(sessionId))
    const withCoords = { ...dart(0.3), dart: { ...dart(0.3).dart, coords: { x: 0, y: 0.3 } } }
    await play(e, ['visit.opened', { visit_id: 'v' }], ['dart.detected', withCoords])
    const mid = e.getSnapshot(sessionId)
    expectValid(mid)
    expect(SnapshotSchema.safeParse(mid).success).toBe(true)
    await play(e, ['takeout.finished', {}])
    expectValid(e.getSnapshot(sessionId))
    // Bob is up, by hand: a segment alone is refused, a spot on the board counts
    const segment = { name: 'S20', number: 20, bed: 'SingleInner', multiplier: 1 } as const
    await e.onUserAction(sessionId, 'u1', { type: 'add_dart', segment })
    expect(e.getSnapshot(sessionId)?.game.currentVisitDarts).toHaveLength(0)
    await e.onUserAction(sessionId, 'u1', { type: 'add_dart', segment, coords: { x: 0, y: 0.3 } })
    expect(e.getSnapshot(sessionId)?.game.currentVisitDarts).toHaveLength(1)
  })

  it("Minigolf keeps a wall's own thickness", async () => {
    const e = engine()
    const { sessionId } = await e.create('u1', 'board-1', 'minigolf', { ...minigolfModule.defaultConfig, course: 'test' }, players)
    const snap = structuredClone(e.getSnapshot(sessionId)) as any
    snap.game.hole.walls = [
      {
        points: [
          [100, 100],
          [300, 100],
        ],
        thickness: 12,
      },
    ]
    expectValid(snap)
    const parsed = SnapshotSchema.parse(snap)
    expect(parsed.gameId === 'minigolf' && parsed.game.hole.walls[0]?.thickness).toBe(12)
  })

  it('X01 without bull off, after a visit', async () => {
    const e = engine()
    const { sessionId } = await e.create('u1', 'board-1', 'x01', x01Module.defaultConfig, players)
    await play(e, ['visit.opened', { visit_id: 'v' }], ['dart.detected', dart(0.3)], ['takeout.finished', {}])
    expectValid(e.getSnapshot(sessionId))
  })

  it('X01 with any start score', async () => {
    const e = engine()
    const { sessionId } = await e.create('u1', 'board-1', 'x01', { ...x01Module.defaultConfig, startScore: 101 }, players)
    expectValid(e.getSnapshot(sessionId))
  })

  it('X01 during and after a bull off', async () => {
    const e = engine()
    const { sessionId } = await e.create('u1', 'board-1', 'x01', { ...x01Module.defaultConfig, bullOff: 'wdc' }, players)
    expectValid(e.getSnapshot(sessionId))
    await play(
      e,
      ['visit.opened', { visit_id: 'a' }],
      ['dart.detected', dart(0.2)],
      ['takeout.finished', {}],
      ['visit.opened', { visit_id: 'b' }],
      ['dart.detected', dart(0.05)],
      ['takeout.finished', {}],
    )
    const snap = e.getSnapshot(sessionId)!
    expect((snap.game as { bullOff: { result: unknown } }).bullOff.result).not.toBeNull()
    expectValid(snap)
  })

  it('121, after a visit', async () => {
    const e = engine()
    const { sessionId } = await e.create('u1', 'board-1', 'p121', p121Module.defaultConfig, players)
    expectValid(e.getSnapshot(sessionId))
    await play(e, ['visit.opened', { visit_id: 'v' }], ['dart.detected', dart(0.3)], ['takeout.finished', {}])
    expectValid(e.getSnapshot(sessionId))
  })

  it('Higher Lower, after a couple of visits', async () => {
    const e = engine()
    const { sessionId } = await e.create('u1', 'board-1', 'hilo', hiloModule.defaultConfig, players)
    expectValid(e.getSnapshot(sessionId))
    await play(e, ['visit.opened', { visit_id: 'a' }], ['dart.detected', dart(0.3)], ['takeout.finished', {}])
    expectValid(e.getSnapshot(sessionId))
    await play(e, ['visit.opened', { visit_id: 'b' }], ['dart.detected', dart(0.3)], ['takeout.finished', {}])
    expectValid(e.getSnapshot(sessionId))
  })

  it('Cricket, after a visit', async () => {
    const e = engine()
    const { sessionId } = await e.create('u1', 'board-1', 'cricket', cricketModule.defaultConfig, players)
    expectValid(e.getSnapshot(sessionId))
    await play(e, ['visit.opened', { visit_id: 'v' }], ['dart.detected', dart(0.3)], ['takeout.finished', {}])
    expectValid(e.getSnapshot(sessionId))
  })

  it("a game with a board per seat, as a seat's controller sees it", async () => {
    const e = engine()
    const { sessionId } = await e.createWithSeats({
      ownerUserId: 'host',
      gameId: 'x01',
      config: x01Module.defaultConfig,
      seats: [
        { name: 'Host', userId: 'host', controllerUserId: 'host', boardId: 'board-a', boardName: 'Kitchen', bot: null },
        { name: 'Lena', userId: 'lena', controllerUserId: 'lena', boardId: 'board-b', boardName: null, bot: null },
      ],
    })
    await e.onBridgeEvent('board-a', 'board.status', { status: 'Throw', running: true, event: 'x' })
    const snap = e.getSnapshot(sessionId, {
      viewerUserId: 'lena',
      connectedUserIds: new Set(['lena']),
      disconnectedAt: u => (u === 'host' ? new Date('2026-10-02T18:00:00.000Z') : null),
      isBoardOnline: b => b === 'board-b',
      spectators: 0,
    })
    expect(snap?.seats[0]?.disconnectedAt).toBe('2026-10-02T18:00:00.000Z')
    expectValid(snap)
    expect(SnapshotSchema.safeParse(snap).success).toBe(true)
  })
})
