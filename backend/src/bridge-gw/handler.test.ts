import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createHash } from 'crypto'
import { EventEmitter } from 'events'
import type { AddressInfo } from 'net'
import Fastify from 'fastify'
import fastifyWebsocket from '@fastify/websocket'
// Node's own WebSocket can't send headers
import { WebSocket as WsClient } from 'ws'
import { log } from '../log.js'
import { BRIDGE_SILENCE_MS, BridgeConnections, PING_LEVEL } from './connections.js'
import { visionPart } from '../test/visionSamples.js'
import { CameraStills, MAX_STILL_BYTES } from '../camera/store.js'
import { LightsStore } from '../lights/store.js'
import { BigScreenState } from '../boards/bigScreenState.js'
import { MotionState } from '../boards/motionState.js'
import { CameraHealthStore } from '../boards/cameraHealth.js'
import { LobbyHub } from '../lobby/hub.js'

vi.mock('../db/queries.js', () => ({
  getBoardByTokenHash: vi.fn(),
  insertBridgeEvent: vi.fn().mockResolvedValue({ inserted: true }),
  updateBoardHardwareId: vi.fn().mockResolvedValue(undefined),
}))
import * as queries from '../db/queries.js'
vi.mock('../db/boardDiagnostics.js', () => ({
  saveDiagnostics: vi.fn().mockResolvedValue(undefined),
  saveBridgeSeen: vi.fn().mockResolvedValue(undefined),
  telemetryEnabled: vi.fn().mockResolvedValue(true),
}))
import { saveBridgeSeen, saveDiagnostics, telemetryEnabled } from '../db/boardDiagnostics.js'
vi.mock('./telemetry.js', () => ({ emitTelemetry: vi.fn() }))
import { emitTelemetry } from './telemetry.js'
import { sampleDiagnostics } from '../test/diagnostics.js'
import { CameraStatus } from '../boards/cameraStatus.js'
import { BridgeUpdates } from '../boards/bridgeUpdate.js'
import { handleBridgeConnection, bridgeConnections, parseEnvelope, parseHello, bridgeToken } from './handler.js'
import { MAX_TELEMETRY_BYTES } from './reports.js'

describe('bridge-gw token auth', () => {
  it('SHA-256 of token produces consistent hash', () => {
    const token = 'dev-bridge-token'
    const hash1 = createHash('sha256').update(token).digest('hex')
    const hash2 = createHash('sha256').update(token).digest('hex')
    expect(hash1).toBe(hash2)
    expect(hash1).toHaveLength(64)
  })

  it('different tokens produce different hashes', () => {
    const h1 = createHash('sha256').update('token-a').digest('hex')
    const h2 = createHash('sha256').update('token-b').digest('hex')
    expect(h1).not.toBe(h2)
  })

  it('takes the token from the Authorization header, or the query an older bridge sends', () => {
    expect(bridgeToken('Bearer abc', {})).toEqual({ token: 'abc' })
    expect(bridgeToken('Bearer abc', { token: 'old' })).toEqual({ token: 'abc' })
    expect(bridgeToken(undefined, { token: 'old' })).toEqual({ token: 'old', inUrl: true })
    expect(bridgeToken('Basic abc', {})).toEqual({})
    expect(bridgeToken(undefined, {})).toEqual({})
  })
})

describe('BridgeConnections', () => {
  it('register evicts existing connection for same boardDbId', () => {
    const bc = new BridgeConnections()
    const ws1 = { readyState: 1, close: vi.fn(), send: vi.fn() } as any
    const ws2 = { readyState: 1, close: vi.fn(), send: vi.fn() } as any
    const conn1 = {
      ws: ws1,
      boardDbId: null,
      hardwareBoardId: null,
      bridgeId: null,
      bootId: null,
      bmVersion: null,
      bmUrl: null,
      bridgeUpdatable: false,
      connectedAt: new Date(),
      helloReceived: false,
    }
    const conn2 = {
      ws: ws2,
      boardDbId: null,
      hardwareBoardId: null,
      bridgeId: null,
      bootId: null,
      bmVersion: null,
      bmUrl: null,
      bridgeUpdatable: false,
      connectedAt: new Date(),
      helloReceived: false,
    }
    bc.add(conn1)
    bc.register(conn1, 'board-ulid-1')
    bc.add(conn2)
    bc.register(conn2, 'board-ulid-1')
    expect(ws1.close).toHaveBeenCalledWith(1001, 'replaced by new connection')
    expect(bc.get('board-ulid-1')?.ws).toBe(ws2)
  })

  it('remove cleans up the connection', () => {
    const bc = new BridgeConnections()
    const ws = { readyState: 1, close: vi.fn(), send: vi.fn() } as any
    const conn = {
      ws,
      boardDbId: 'board-ulid-1',
      hardwareBoardId: null,
      bridgeId: null,
      bootId: null,
      bmVersion: null,
      bmUrl: null,
      bridgeUpdatable: false,
      connectedAt: new Date(),
      helloReceived: true,
    }
    bc.add(conn)
    bc.register(conn, 'board-ulid-1')
    bc.remove(conn)
    expect(bc.get('board-ulid-1')).toBeUndefined()
  })

  it('a replaced connection closing late leaves the new one online', () => {
    const bc = new BridgeConnections()
    const mk = () => ({
      ws: { readyState: 1, close: vi.fn(), send: vi.fn() } as any,
      boardDbId: null,
      hardwareBoardId: null,
      bridgeId: null,
      bootId: null,
      bmVersion: null,
      bmUrl: null,
      bridgeUpdatable: false,
      connectedAt: new Date(),
      helloReceived: true,
    })
    const old = mk(),
      fresh = mk()
    bc.add(old)
    bc.register(old, 'board-ulid-1')
    bc.add(fresh)
    bc.register(fresh, 'board-ulid-1')
    // The old socket's close event arrives after the reconnect registered
    bc.remove(old)
    expect(bc.isOnline('board-ulid-1')).toBe(true)
    expect(bc.get('board-ulid-1')).toBe(fresh)
  })

  it('isOnline returns true for a registered board', () => {
    const bc = new BridgeConnections()
    const ws = { readyState: 1, close: vi.fn(), send: vi.fn() } as any
    const conn = {
      ws,
      boardDbId: null,
      hardwareBoardId: null,
      bridgeId: null,
      bootId: null,
      bmVersion: null,
      bmUrl: null,
      bridgeUpdatable: false,
      connectedAt: new Date(),
      helloReceived: false,
    }
    bc.add(conn)
    bc.register(conn, 'board-ulid-1')
    expect(bc.isOnline('board-ulid-1')).toBe(true)
    expect(bc.isOnline('other')).toBe(false)
  })

  it('bmUrl is accessible after registering a connection', () => {
    const bc = new BridgeConnections()
    const ws = { readyState: 1, close: vi.fn(), send: vi.fn() } as any
    const conn = {
      ws,
      boardDbId: null,
      hardwareBoardId: null,
      bridgeId: null,
      bootId: null,
      bmVersion: '1.0.7',
      bmUrl: 'http://192.168.0.109:3180',
      bridgeUpdatable: false,
      connectedAt: new Date(),
      helloReceived: true,
    }
    bc.add(conn)
    bc.register(conn, 'board-ulid-1')
    expect(bc.get('board-ulid-1')?.bmUrl).toBe('http://192.168.0.109:3180')
  })
})

describe('bridgeGwPlugin', () => {
  it("checks the token a bridge sends in the Authorization header, not the URL's", async () => {
    vi.mocked(queries.getBoardByTokenHash).mockClear().mockResolvedValue(undefined)
    const { bridgeGwPlugin } = await import('./handler.js')
    const app = Fastify()
    await app.register(fastifyWebsocket)
    await app.register(bridgeGwPlugin, { db: {} as any, engine: {} as any })
    await app.listen({ port: 0, host: '127.0.0.1' })
    try {
      const { port } = app.server.address() as AddressInfo
      const ws = new WsClient(`ws://127.0.0.1:${port}/bridge?token=old`, { headers: { authorization: 'Bearer s3cr3t' } })
      // An unknown token closes the socket
      await new Promise(resolve => ws.once('close', resolve))
      expect(vi.mocked(queries.getBoardByTokenHash).mock.calls.map(c => c[1])).toEqual([
        createHash('sha256').update('s3cr3t').digest('hex'),
      ])
    } finally {
      await app.close()
    }
  })

  it('exports bridgeConnections instance', async () => {
    const { bridgeConnections } = await import('./handler.js')
    expect(bridgeConnections).toBeDefined()
  })

  it('forwards the lights hooks from its opts to the connection it handles', async () => {
    vi.mocked(queries.getBoardByTokenHash)
      .mockClear()
      .mockResolvedValue({ id: 'board-plugin-1', hardware_id: null } as any)
    const engine = { onBridgeEvent: vi.fn().mockResolvedValue(undefined), onBoardPresence: vi.fn() } as any
    const onBridgeHello = vi.fn()
    const { bridgeGwPlugin } = await import('./handler.js')
    const app = Fastify()
    await app.register(fastifyWebsocket)
    await app.register(bridgeGwPlugin, { db: {} as any, engine, onBridgeHello })
    await app.listen({ port: 0, host: '127.0.0.1' })
    try {
      const { port } = app.server.address() as AddressInfo
      const ws = new WsClient(`ws://127.0.0.1:${port}/bridge`, { headers: { authorization: 'Bearer tok' } })
      await new Promise(resolve => ws.once('open', resolve))
      ws.send(JSON.stringify({ kind: 'bridge.hello', data: {} }))
      await new Promise(r => setTimeout(r, 200))
      expect(onBridgeHello).toHaveBeenCalledWith('board-plugin-1')
      ws.close()
    } finally {
      await app.close()
    }
  })
})

class FakeSocket extends EventEmitter {
  readonly OPEN = 1
  readyState = 1
  close = vi.fn()
  send = vi.fn()
  terminate = vi.fn()
  ping = vi.fn()
}

const flush = () => new Promise(r => setImmediate(r))

describe('handleBridgeConnection', () => {
  it('a bridge that closes while its token is checked never shows the board online', async () => {
    let resolveBoard!: (b: any) => void
    vi.mocked(queries.getBoardByTokenHash).mockReturnValue(
      new Promise(r => {
        resolveBoard = r
      }) as any,
    )
    const presence = vi.fn()
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine: {} as any, onBoardPresence: presence })
    socket.readyState = 3
    socket.emit('close')
    resolveBoard({ id: 'board-gone', hardware_id: null })
    await flush()
    expect(bridgeConnections.isOnline('board-gone')).toBe(false)
    expect(presence).not.toHaveBeenCalledWith('board-gone')
  })

  it('does not drop bridge.hello that arrives before the token lookup resolves', async () => {
    // getBoardByTokenHash stays pending so hello arrives during the auth window.
    let resolveBoard!: (b: any) => void
    vi.mocked(queries.getBoardByTokenHash).mockReturnValue(
      new Promise(r => {
        resolveBoard = r
      }) as any,
    )
    const engine = { onBridgeEvent: vi.fn().mockResolvedValue(undefined) } as any
    const socket = new FakeSocket()

    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine })

    // hello sent immediately on connect — before auth resolves
    socket.emit(
      'message',
      Buffer.from(
        JSON.stringify({
          kind: 'bridge.hello',
          data: { bridge_version: 'v0.4.2', bm_version: '1.0', bm_url: 'http://board' },
        }),
      ),
    )
    await flush()

    // auth resolves after hello already arrived
    resolveBoard({ id: 'board-1', hardware_id: null })
    await flush()
    await flush()

    // a real board event follows
    socket.emit(
      'message',
      Buffer.from(
        JSON.stringify({
          v: 1,
          seq: 1,
          kind: 'bm.frame',
          bridge_id: 'br',
          boot_id: 'boot',
          recv_wall: new Date().toISOString(),
          data: {},
        }),
      ),
    )
    await flush()
    await flush()

    // hello was processed (not dropped) → no 4400, and the event was acked
    expect(socket.close).not.toHaveBeenCalledWith(4400, 'expected bridge.hello')
    expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ ack: 1, boot_id: 'boot' }))

    // both versions from the hello are kept on the connection
    const conn = bridgeConnections.get('board-1')
    expect(conn?.bridgeVersion).toBe('v0.4.2')
    expect(conn?.bmVersion).toBe('1.0')
  })

  it('answers the bridge heartbeat ping with a pong, without a warning', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-3', hardware_id: null } as any)
    const warn = vi.spyOn(log, 'warn').mockImplementation(() => undefined)
    const engine = { onBridgeEvent: vi.fn().mockResolvedValue(undefined) } as any
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine })
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    // transport.go sends this every 20 s; any reply resets the bridge's 45 s read deadline
    socket.emit('message', Buffer.from(JSON.stringify({ ping: '1' })))
    await flush()
    await flush()

    expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ pong: '1' }))
    expect(warn).not.toHaveBeenCalled()
    expect(engine.onBridgeEvent).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('warns about an event whose envelope does not match the schema, and does not ack it', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-2', hardware_id: null } as any)
    const warn = vi.spyOn(log, 'warn').mockImplementation(() => undefined)
    const engine = { onBridgeEvent: vi.fn().mockResolvedValue(undefined) } as any
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine })
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    socket.emit(
      'message',
      Buffer.from(
        JSON.stringify({
          v: 1,
          seq: 5,
          kind: 'dart.detected',
          bridge_id: 'br',
          boot_id: 'boot',
          recv_wall: '',
          data: {},
        }),
      ),
    )
    await flush()
    await flush()

    // The next ack would silently cover it on the bridge side: the warning is the only trace
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ kind: 'dart.detected', seq: 5 }), expect.stringContaining('envelope'))
    expect(socket.send).not.toHaveBeenCalledWith(JSON.stringify({ ack: 5, boot_id: 'boot' }))
    warn.mockRestore()
  })

  it('closes the socket when storing an event fails, and acks nothing after it', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-11', hardware_id: null } as any)
    vi.mocked(queries.insertBridgeEvent).mockRejectedValueOnce(new Error('db down'))
    const error = vi.spyOn(log, 'error').mockImplementation(() => undefined)
    const engine = { onBridgeEvent: vi.fn().mockResolvedValue(undefined), onBoardPresence: vi.fn() } as any
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine })
    const event = (seq: number) =>
      Buffer.from(
        JSON.stringify({
          v: 1,
          seq,
          kind: 'dart.detected',
          bridge_id: 'br',
          boot_id: 'boot',
          recv_wall: new Date().toISOString(),
          data: {},
        }),
      )
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    socket.emit('message', event(1))
    socket.emit('message', event(2))
    for (let i = 0; i < 5; i++) await flush()

    // The bridge's acks are cumulative: acking 2 would drop the unstored 1 from its outbox
    expect(socket.close).toHaveBeenCalledWith(1011, expect.any(String))
    expect(socket.send).not.toHaveBeenCalled()
    expect(engine.onBridgeEvent).not.toHaveBeenCalled()
    error.mockRestore()
  })

  it('acks telemetry without storing it or passing it to the game', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-12', hardware_id: null } as any)
    vi.mocked(queries.insertBridgeEvent).mockClear()
    const engine = { onBridgeEvent: vi.fn().mockResolvedValue(undefined), onBoardPresence: vi.fn() } as any
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine })
    const event = (seq: number, kind: string) =>
      Buffer.from(JSON.stringify({ v: 1, seq, kind, bridge_id: 'br', boot_id: 'boot', recv_wall: new Date().toISOString(), data: {} }))
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    socket.emit('message', event(1, 'bm.frame'))
    socket.emit('message', event(2, 'motion'))
    socket.emit('message', event(3, 'dart.detected'))
    for (let i = 0; i < 5; i++) await flush()

    expect(socket.send.mock.calls.map(c => c[0])).toEqual([1, 2, 3].map(ack => JSON.stringify({ ack, boot_id: 'boot' })))
    expect(vi.mocked(queries.insertBridgeEvent).mock.calls.map(c => c[1].kind)).toEqual(['dart.detected'])
    expect(engine.onBridgeEvent.mock.calls.map((c: unknown[]) => c[1])).toEqual(['dart.detected'])
  })

  it('tells the lobbies when a board comes online and when it drops', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-9', hardware_id: null } as any)
    const engine = { onBridgeEvent: vi.fn(), onBoardPresence: vi.fn() } as any
    const onBoardPresence = vi.fn()
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine, onBoardPresence })
    await flush()
    expect(onBoardPresence).toHaveBeenCalledWith('board-9')
    socket.emit('close')
    expect(onBoardPresence).toHaveBeenCalledTimes(2)
  })

  it('tells them once when the socket errors and then closes', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-10', hardware_id: null } as any)
    const engine = { onBridgeEvent: vi.fn(), onBoardPresence: vi.fn() } as any
    const onBoardPresence = vi.fn()
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine, onBoardPresence })
    await flush()
    socket.emit('error', new Error('reset'))
    socket.emit('close')
    expect(onBoardPresence).toHaveBeenCalledTimes(2)
    expect(engine.onBoardPresence).toHaveBeenCalledTimes(2)
  })

  it("tells the owner's /ws/me once the bridge said hello, and when it drops", async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-11', hardware_id: null, owner_user_id: 'chris' } as any)
    const hub = new LobbyHub()
    const me = { readyState: 1, send: vi.fn(), close: vi.fn() } as any
    hub.addMeSocket(
      'chris',
      me,
      { type: 'me', invites: [], teamInvites: [], guestClaims: [], tournamentRequests: [], lobby: null, game: null },
      { type: 'friends', friends: [], incoming: [], outgoing: [] },
    )
    me.send.mockClear()
    const socket = new FakeSocket()
    handleBridgeConnection(
      socket as any,
      { token: 'tok' },
      { db: {} as any, engine: { onBoardPresence: vi.fn() } as any, onBoardStatus: (u, b, o) => hub.sendBoardStatus(u, b, o) },
    )
    await flush()
    expect(me.send).not.toHaveBeenCalled()
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    await flush()
    socket.emit('close')
    expect(me.send.mock.calls.map((c: unknown[]) => JSON.parse(c[0] as string))).toEqual([
      { type: 'board.status', boardId: 'board-11', online: true },
      { type: 'board.status', boardId: 'board-11', online: false },
    ])
  })
})

describe('Board Manager reachability', () => {
  async function connect(boardId: string, hello: object) {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: boardId, hardware_id: null, owner_user_id: 'u-bm' } as any)
    vi.mocked(queries.insertBridgeEvent).mockClear().mockResolvedValue({ inserted: true, id: 'ev-bm' })
    const onBoardStatus = vi.fn()
    const socket = new FakeSocket()
    handleBridgeConnection(
      socket as any,
      { token: 'tok' },
      { db: {} as any, engine: { onBridgeEvent: vi.fn(), onBoardPresence: vi.fn() } as any, onBoardStatus },
    )
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: hello })))
    await flush()
    return { socket, onBoardStatus }
  }
  const link = (up: boolean) =>
    Buffer.from(
      JSON.stringify({
        v: 1,
        seq: 1,
        kind: 'bm.link',
        bridge_id: 'br',
        boot_id: 'boot',
        recv_wall: new Date().toISOString(),
        data: { up },
      }),
    )

  it('is unknown for a bridge that does not say (0.13 and older)', async () => {
    await connect('board-bm-old', {})
    expect(bridgeConnections.get('board-bm-old')?.bmUp).toBeNull()
  })

  it('follows the hello, then each bm.link, and tells the owner', async () => {
    const { socket, onBoardStatus } = await connect('board-bm-new', { bm_up: false })
    expect(bridgeConnections.get('board-bm-new')?.bmUp).toBe(false)
    onBoardStatus.mockClear()
    socket.emit('message', link(true))
    await flush()
    await flush()
    expect(bridgeConnections.get('board-bm-new')?.bmUp).toBe(true)
    expect(onBoardStatus).toHaveBeenCalledWith('u-bm', 'board-bm-new', true)
  })
})

describe('motion state', () => {
  const frame = (seq: number, kind: string, data: object) =>
    Buffer.from(JSON.stringify({ v: 1, seq, kind, bridge_id: 'br', boot_id: 'boot', recv_wall: '2026-01-01T10:00:00.000Z', data }))

  it('is kept in memory without being stored, and cleared when the Board Manager link drops or the bridge goes', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-motion', hardware_id: null, owner_user_id: 'u-motion' } as any)
    vi.mocked(queries.insertBridgeEvent).mockClear().mockResolvedValue({ inserted: true, id: 'ev-m' })
    const motionState = new MotionState()
    const socket = new FakeSocket()
    handleBridgeConnection(
      socket as any,
      { token: 'tok' },
      { db: {} as any, engine: { onBridgeEvent: vi.fn(), onBoardPresence: vi.fn() } as any, motionState },
    )
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    await flush()
    expect(motionState.get('board-motion')).toBeNull()

    socket.emit('message', frame(1, 'motion.state', { state: 'takeout', takeout: 'partial' }))
    await flush()
    await flush()
    expect(motionState.get('board-motion')).toEqual({ state: 'takeout', takeout: 'partial', since: '2026-01-01T10:00:00.000Z' })
    expect(queries.insertBridgeEvent).not.toHaveBeenCalled()
    expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ ack: 1, boot_id: 'boot' }))

    socket.emit('message', frame(2, 'bm.link', { up: false }))
    await flush()
    await flush()
    expect(motionState.get('board-motion')).toBeNull()

    socket.emit('message', frame(3, 'motion.state', { state: 'dart' }))
    await flush()
    await flush()
    expect(motionState.get('board-motion')?.state).toBe('dart')
    socket.emit('close')
    expect(motionState.get('board-motion')).toBeNull()
  })
})

describe('camera health', () => {
  const report = (driftMm: number) =>
    Buffer.from(
      JSON.stringify({
        kind: 'camera.health',
        data: {
          sent_at: '2026-01-01T10:00:00Z',
          fps: 29.5,
          calibrated_at: '2025-12-03T18:00:00Z',
          cameras: [
            {
              index: 0,
              input: '/dev/video0',
              frame_age_ms: 30,
              darts: 20,
              unseen: 0,
              stopped: false,
              drift: { checked_at: '2026-01-01T09:58:00Z', mm: driftMm },
            },
            { index: 1, input: '/dev/video2', frame_age_ms: 31, delay_ms: 90, darts: 20, unseen: 1, fit_mm: 0.6, stopped: false },
          ],
          detector: { failures: 2, last_error: 'no blob', last_error_at: '2026-01-01T09:00:00Z' },
        },
      }),
    )

  it('keeps the latest report, tells the owner only when a verdict changes, and forgets it when the bridge goes', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-cams', hardware_id: null, owner_user_id: 'u-cams' } as any)
    vi.mocked(queries.insertBridgeEvent).mockClear()
    const cameraHealth = new CameraHealthStore()
    const onBoardStatus = vi.fn()
    const socket = new FakeSocket()
    handleBridgeConnection(
      socket as any,
      { token: 'tok' },
      { db: {} as any, engine: { onBridgeEvent: vi.fn(), onBoardPresence: vi.fn() } as any, cameraHealth, onBoardStatus },
    )
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    await flush()
    onBoardStatus.mockClear()

    socket.emit('message', report(0.4))
    await flush()
    const h = cameraHealth.get('board-cams')
    expect(h).toMatchObject({ fps: 29.5, calibratedAt: '2025-12-03T18:00:00Z', detectorFailures: 2, detectorError: 'no blob' })
    expect(h?.cameras).toEqual([
      {
        index: 0,
        input: '/dev/video0',
        verdict: 'ok',
        frameAgeMs: 30,
        delayMs: null,
        darts: 20,
        unseen: 0,
        fitMm: null,
        drift: { checkedAt: '2026-01-01T09:58:00Z', mm: 0.4, error: null },
        stopped: false,
        error: null,
      },
      {
        index: 1,
        input: '/dev/video2',
        verdict: 'ok',
        frameAgeMs: 31,
        delayMs: 90,
        darts: 20,
        unseen: 1,
        fitMm: 0.6,
        drift: null,
        stopped: false,
        error: null,
      },
    ])
    expect(onBoardStatus).toHaveBeenCalledTimes(1)
    expect(queries.insertBridgeEvent).not.toHaveBeenCalled()

    socket.emit('message', report(0.5))
    await flush()
    expect(onBoardStatus).toHaveBeenCalledTimes(1)

    socket.emit('message', report(2.4))
    await flush()
    expect(cameraHealth.get('board-cams')?.cameras[0].verdict).toBe('moved')
    expect(onBoardStatus).toHaveBeenCalledTimes(2)

    socket.emit('close')
    expect(cameraHealth.get('board-cams')).toBeNull()
  })
})

describe('a bridge that goes silent', () => {
  it('stays online through a quiet spell, then is dropped and its owner told the board is offline', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-silent', hardware_id: null, owner_user_id: 'u-silent' } as any)
    const onBoardStatus = vi.fn()
    const socket = new FakeSocket()
    // Like ws: the socket is gone at once, without a close handshake
    socket.terminate.mockImplementation(() => socket.emit('close'))
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine: { onBoardPresence: vi.fn() } as any, onBoardStatus })
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    await flush()
    expect(onBoardStatus).toHaveBeenLastCalledWith('u-silent', 'board-silent', true)

    bridgeConnections.closeSilent(Date.now() + BRIDGE_SILENCE_MS / 2)
    expect(socket.terminate).not.toHaveBeenCalled()
    expect(bridgeConnections.isOnline('board-silent')).toBe(true)

    bridgeConnections.closeSilent(Date.now() + BRIDGE_SILENCE_MS + 1_000)
    expect(socket.terminate).toHaveBeenCalled()
    expect(bridgeConnections.isOnline('board-silent')).toBe(false)
    expect(onBoardStatus).toHaveBeenLastCalledWith('u-silent', 'board-silent', false)
  })

  const helloAt = async (boardId: string, level: number) => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: boardId, hardware_id: null, owner_user_id: 'u-slow' } as any)
    const socket = new FakeSocket()
    socket.terminate.mockImplementation(() => socket.emit('close'))
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine: { onBoardPresence: vi.fn() } as any })
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: { level } })))
    await flush()
    return socket
  }

  it("stays online while it answers the sweep's pings, though no message of its gets through", async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const socket = await helloAt('board-slow', PING_LEVEL)
      const start = Date.now()
      for (const at of [20_000, 40_000, 60_000, 80_000, 100_000]) {
        vi.setSystemTime(start + at)
        bridgeConnections.closeSilent()
        socket.emit('pong')
      }
      expect(socket.ping).toHaveBeenCalledTimes(5)
      expect(socket.terminate).not.toHaveBeenCalled()
      expect(bridgeConnections.isOnline('board-slow')).toBe(true)

      vi.setSystemTime(start + 100_000 + BRIDGE_SILENCE_MS + 1)
      bridgeConnections.closeSilent()
      expect(socket.terminate).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('never pings a bridge below the ping level, whose one-frame stills could hold the pong too long', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const socket = await helloAt('board-old', PING_LEVEL - 1)
      const start = Date.now()
      vi.setSystemTime(start + 40_000)
      bridgeConnections.closeSilent()
      expect(socket.ping).not.toHaveBeenCalled()
      expect(socket.terminate).not.toHaveBeenCalled()

      vi.setSystemTime(start + BRIDGE_SILENCE_MS + 1)
      bridgeConnections.closeSilent()
      expect(socket.ping).not.toHaveBeenCalled()
      expect(socket.terminate).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe("a camera board's training samples", () => {
  it('asks the bridge after its hello, and hands each vision.sample part to the collector', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-v1', hardware_id: null } as any)
    const engine = { onBridgeEvent: vi.fn().mockResolvedValue(undefined), onBoardPresence: vi.fn() } as any
    const samples = { announce: vi.fn(), visionPart: vi.fn(), event: vi.fn(), clear: vi.fn(), still: vi.fn() }
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine, stills: new CameraStills(), samples: samples as any })
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    await flush()
    expect(samples.announce).toHaveBeenCalledWith('board-v1')
    const part = visionPart(14, 0, 1)
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'vision.sample', data: part })))
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'vision.sample', data: { ...part, cam: 9 } })))
    await flush()
    expect(samples.visionPart).toHaveBeenCalledOnce()
    expect(samples.visionPart).toHaveBeenCalledWith('board-v1', part)
    expect(socket.send).not.toHaveBeenCalled()
  })
})

describe('camera stills from the bridge', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9])
  const stillMsg = (cam: number, bytes: Buffer = jpeg) =>
    Buffer.from(
      JSON.stringify({
        kind: 'camera.still',
        data: { cam, captured_at: '2026-10-04T12:00:00Z', content_type: 'image/jpeg', data: bytes.toString('base64') },
      }),
    )
  async function connect(boardId: string) {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: boardId, hardware_id: null } as any)
    vi.mocked(queries.insertBridgeEvent).mockClear()
    const engine = { onBridgeEvent: vi.fn().mockResolvedValue(undefined), onBoardPresence: vi.fn() } as any
    const stills = new CameraStills()
    const onCameraStill = vi.fn()
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine, stills, onCameraStill })
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    await flush()
    return { engine, stills, onCameraStill, socket }
  }

  it('keeps the still for its board and camera and tells the games, without storing or acking an event', async () => {
    const { engine, stills, onCameraStill, socket } = await connect('board-c1')
    const warn = vi.spyOn(log, 'warn').mockImplementation(() => undefined)
    socket.emit('message', stillMsg(2))
    await flush()
    await flush()

    const still = stills.get('board-c1', 2)
    expect(still?.bytes).toEqual(jpeg)
    expect(still?.contentType).toBe('image/jpeg')
    expect(still?.capturedAt).toBe('2026-10-04T12:00:00Z')
    expect(onCameraStill).toHaveBeenCalledWith('board-c1', 2, still?.version)
    expect(queries.insertBridgeEvent).not.toHaveBeenCalled()
    expect(engine.onBridgeEvent).not.toHaveBeenCalled()
    expect(socket.send).not.toHaveBeenCalled()
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it("forgets the board's stills when its bridge drops", async () => {
    const { stills, socket } = await connect('board-c3')
    socket.emit('message', stillMsg(0))
    await flush()
    await flush()
    expect(stills.versions('board-c3')).toHaveLength(1)
    socket.emit('close')
    expect(stills.versions('board-c3')).toEqual([])
  })

  it('keeps the stills when an old connection of a board closes after its successor came', async () => {
    const first = await connect('board-c4')
    const stills = first.stills
    // The bridge reconnects: a new socket registers before the old one's close arrives
    const fresh = new FakeSocket()
    handleBridgeConnection(fresh as any, { token: 'tok' }, { db: {} as any, engine: first.engine, stills })
    await flush()
    fresh.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    fresh.emit('message', stillMsg(1))
    await flush()
    await flush()
    first.socket.emit('close')
    expect(stills.versions('board-c4').map(v => v.cam)).toEqual([1])
  })

  it('keeps the combined still as camera 3', async () => {
    const { stills, onCameraStill, socket } = await connect('board-c5')
    socket.emit('message', stillMsg(3))
    await flush()
    await flush()
    expect(stills.get('board-c5', 3)?.bytes).toEqual(jpeg)
    expect(onCameraStill).toHaveBeenCalledWith('board-c5', 3, stills.get('board-c5', 3)?.version)
  })

  it('drops a still over 1 MiB, and a malformed one', async () => {
    const { stills, onCameraStill, socket } = await connect('board-c2')
    const warn = vi.spyOn(log, 'warn').mockImplementation(() => undefined)
    socket.emit('message', stillMsg(0, Buffer.alloc(MAX_STILL_BYTES + 1, 0xff)))
    socket.emit('message', stillMsg(4))
    await flush()
    await flush()
    expect(stills.get('board-c2', 0)).toBeUndefined()
    expect(stills.versions('board-c2')).toEqual([])
    expect(onCameraStill).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})

describe('BridgeConnections silence sweep', () => {
  const conn = () =>
    ({
      ws: { readyState: 1, OPEN: 1, close: vi.fn(), terminate: vi.fn(), ping: vi.fn(), send: vi.fn() },
      boardDbId: null,
      hardwareBoardId: null,
      bridgeId: null,
      bootId: null,
      bmVersion: null,
      bmUrl: null,
      bridgeUpdatable: false,
      connectedAt: new Date(),
      helloReceived: true,
    }) as any

  it('closes a bridge that sent nothing for the silence limit (a wedged bridge whose socket stays open), keeps one that did', () => {
    const bc = new BridgeConnections()
    const quiet = conn()
    const talking = conn()
    bc.add(quiet, 0)
    bc.add(talking, 0)
    bc.register(quiet, 'b-quiet')
    bc.register(talking, 'b-talking')
    bc.seen(talking, 50_000)
    bc.closeSilent(BRIDGE_SILENCE_MS + 1)
    expect(quiet.ws.terminate).toHaveBeenCalled()
    expect(talking.ws.terminate).not.toHaveBeenCalled()
  })
})

describe('BridgeConnections event feed', () => {
  it('keeps only feed kinds and caps the buffer', () => {
    const bc = new BridgeConnections()
    bc.recordEvent('b1', { at: 't', kind: 'motion', data: {} })
    for (let i = 0; i < 60; i++) bc.recordEvent('b1', { at: String(i), kind: 'dart.detected', data: {} })
    const feed = bc.recentEvents('b1')
    expect(feed).toHaveLength(50)
    expect(feed[0].at).toBe('10')
    expect(feed.every(e => e.kind === 'dart.detected')).toBe(true)
    expect(bc.recentEvents('other')).toEqual([])
  })
})

describe('wled telemetry from the bridge', () => {
  async function connect(boardId: string) {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: boardId, hardware_id: null } as any)
    vi.mocked(queries.insertBridgeEvent).mockClear()
    const engine = { onBridgeEvent: vi.fn().mockResolvedValue(undefined), onBoardPresence: vi.fn() } as any
    const lights = new LightsStore()
    const onLightsFound = vi.fn()
    const onBridgeHello = vi.fn()
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine, lights, onLightsFound, onBridgeHello })
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    await flush()
    return { engine, lights, onLightsFound, onBridgeHello, socket }
  }

  const device = (mac: string) => ({ mac, host: '192.168.1.80', name: 'WLED', leds: 144, version: '0.15.0', segments: 1 })

  it('calls onBridgeHello with the board id once hello is processed', async () => {
    const { onBridgeHello } = await connect('board-h1')
    expect(onBridgeHello).toHaveBeenCalledWith('board-h1')
  })

  it('a scan lands in the store and tells the lights service, without storing or acking an event', async () => {
    const { engine, lights, onLightsFound, socket } = await connect('board-w1')
    socket.emit(
      'message',
      Buffer.from(JSON.stringify({ kind: 'wled.found', data: { devices: [device('aa')], scanned_at: '2026-10-18T12:00:00Z' } })),
    )
    await flush()
    await flush()

    expect(lights.found('board-w1').devices.map(d => d.mac)).toEqual(['aa'])
    expect(onLightsFound).toHaveBeenCalledWith('board-w1', [device('aa')])
    expect(queries.insertBridgeEvent).not.toHaveBeenCalled()
    expect(engine.onBridgeEvent).not.toHaveBeenCalled()
    expect(socket.send).not.toHaveBeenCalled()
  })

  it('a scan with a scan_error lands in the store', async () => {
    const { lights, socket } = await connect('board-w6')
    socket.emit(
      'message',
      Buffer.from(
        JSON.stringify({
          kind: 'wled.found',
          data: { devices: [], scanned_at: '2026-10-18T12:00:00Z', scan_error: 'mdns browse failed' },
        }),
      ),
    )
    await flush()
    await flush()

    expect(lights.found('board-w6').scanError).toBe('mdns browse failed')
  })

  it('a probe reply records a failed probe', async () => {
    const { lights, socket } = await connect('board-w2')
    socket.emit(
      'message',
      Buffer.from(
        JSON.stringify({
          kind: 'wled.found',
          data: { devices: [], scanned_at: '2026-10-18T12:00:00Z', probe_host: '192.168.1.90', probe_error: 'not a WLED device' },
        }),
      ),
    )
    await flush()
    await flush()

    expect(lights.found('board-w2').probe).toEqual({ host: '192.168.1.90', error: 'not a WLED device' })
  })

  it('drops an invalid wled.found payload silently', async () => {
    const { lights, onLightsFound, socket } = await connect('board-w3')
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'wled.found', data: { devices: 'nope' } })))
    await flush()
    await flush()

    expect(lights.found('board-w3').devices).toEqual([])
    expect(onLightsFound).not.toHaveBeenCalled()
  })

  it('a status report lands in the store', async () => {
    const { lights, socket } = await connect('board-w4')
    socket.emit(
      'message',
      Buffer.from(JSON.stringify({ kind: 'wled.status', data: { device_id: 'aa', reachable: false, error: 'timeout' } })),
    )
    await flush()
    await flush()

    expect(lights.status('board-w4', 'aa')).toMatchObject({ reachable: false, error: 'timeout' })
  })

  describe('bigscreen.status', () => {
    const status = (data: object) => Buffer.from(JSON.stringify({ kind: 'bigscreen.status', data }))
    const setup = async (boardId: string) => {
      vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: boardId, hardware_id: null, owner_user_id: 'owner-1' } as any)
      const engine = { onBridgeEvent: vi.fn().mockResolvedValue(undefined), onBoardPresence: vi.fn() } as any
      const bigScreenState = new BigScreenState()
      const onBigScreenStartup = vi.fn()
      const onBoardStatus = vi.fn()
      const socket = new FakeSocket()
      handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine, bigScreenState, onBigScreenStartup, onBoardStatus })
      socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
      await flush()
      onBoardStatus.mockClear()
      return { bigScreenState, onBigScreenStartup, onBoardStatus, socket }
    }
    const send = async (socket: FakeSocket, data: object) => {
      socket.emit('message', status(data))
      await flush()
      await flush()
    }

    it('keeps the report, tells the owner, and asks for an auto open only on a helper startup', async () => {
      const { bigScreenState, onBigScreenStartup, onBoardStatus, socket } = await setup('board-bs1')
      await send(socket, { helper: true, running: false })
      expect(bigScreenState.get('board-bs1')).toEqual({ helper: true, running: false })
      expect(onBoardStatus).toHaveBeenCalledWith('owner-1', 'board-bs1', true)
      await send(socket, { helper: true, running: false, startup: false })
      await send(socket, { helper: false, running: false, startup: true })
      expect(onBigScreenStartup).not.toHaveBeenCalled()
      await send(socket, { helper: true, running: false, startup: true })
      expect(onBigScreenStartup).toHaveBeenCalledWith('board-bs1')
      onBigScreenStartup.mockClear()
      await send(socket, { helper: true, running: true, startup: true })
      expect(onBigScreenStartup).not.toHaveBeenCalled()
    })

    it('clears the report when the bridge drops', async () => {
      const { bigScreenState, socket } = await setup('board-bs2')
      await send(socket, { helper: true, running: true })
      socket.emit('close')
      await flush()
      expect(bigScreenState.get('board-bs2').running).toBe(false)
    })
  })

  it('drops an invalid wled.status payload silently', async () => {
    const { lights, socket } = await connect('board-w5')
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'wled.status', data: { reachable: 'not a boolean' } })))
    await flush()
    await flush()

    expect(lights.status('board-w5', 'aa')).toBeNull()
    expect(socket.send).not.toHaveBeenCalled()
  })

  it("a throwing onLightsFound doesn't close the socket or stop later messages", async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-w7', hardware_id: null } as any)
    vi.mocked(queries.insertBridgeEvent).mockClear()
    const engine = { onBridgeEvent: vi.fn().mockResolvedValue(undefined), onBoardPresence: vi.fn() } as any
    const lights = new LightsStore()
    const onLightsFound = vi.fn().mockImplementation(() => {
      throw new Error('boom')
    })
    const error = vi.spyOn(log, 'error').mockImplementation(() => undefined)
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine, lights, onLightsFound })
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    await flush()
    socket.emit(
      'message',
      Buffer.from(JSON.stringify({ kind: 'wled.found', data: { devices: [device('aa')], scanned_at: '2026-10-18T12:00:00Z' } })),
    )
    await flush()
    await flush()

    expect(onLightsFound).toHaveBeenCalledWith('board-w7', [device('aa')])
    expect(socket.close).not.toHaveBeenCalled()
    expect(error).toHaveBeenCalledWith({ hook: 'onLightsFound', boardId: 'board-w7', err: expect.any(Error) }, 'lights hook failed')

    // the connection keeps processing later messages even though the hook keeps throwing
    socket.emit(
      'message',
      Buffer.from(JSON.stringify({ kind: 'wled.found', data: { devices: [device('bb')], scanned_at: '2026-10-18T12:00:01Z' } })),
    )
    await flush()
    await flush()
    expect(lights.found('board-w7').devices.map(d => d.mac)).toEqual(['bb'])
    expect(socket.close).not.toHaveBeenCalled()
    error.mockRestore()
  })
})

describe('onBoardEvent after an event is applied to the game', () => {
  it('calls onBoardEvent with the board id and kind after the engine call', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-ev1', hardware_id: null } as any)
    vi.mocked(queries.insertBridgeEvent).mockClear().mockResolvedValue({ inserted: true, id: 'ev1' })
    const engine = { onBridgeEvent: vi.fn().mockResolvedValue(undefined), onBoardPresence: vi.fn() } as any
    const onBoardEvent = vi.fn()
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine, onBoardEvent })
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    socket.emit(
      'message',
      Buffer.from(
        JSON.stringify({
          v: 1,
          seq: 1,
          kind: 'takeout.started',
          bridge_id: 'br',
          boot_id: 'boot',
          recv_wall: new Date().toISOString(),
          data: {},
        }),
      ),
    )
    await flush()
    await flush()

    expect(engine.onBridgeEvent).toHaveBeenCalledWith('board-ev1', 'takeout.started', {}, 'ev1')
    expect(onBoardEvent).toHaveBeenCalledWith('board-ev1', 'takeout.started', {})
  })

  it('forwards the event data (board.status) to onBoardEvent', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-ev2', hardware_id: null } as any)
    vi.mocked(queries.insertBridgeEvent).mockClear().mockResolvedValue({ inserted: true, id: 'ev2' })
    const engine = { onBridgeEvent: vi.fn().mockResolvedValue(undefined), onBoardPresence: vi.fn() } as any
    const onBoardEvent = vi.fn()
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine, onBoardEvent })
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    const data = { status: 'Calibrating', event: 'Started', running: true, connected: true }
    socket.emit(
      'message',
      Buffer.from(
        JSON.stringify({
          v: 1,
          seq: 1,
          kind: 'board.status',
          bridge_id: 'br',
          boot_id: 'boot',
          recv_wall: new Date().toISOString(),
          data,
        }),
      ),
    )
    await flush()
    await flush()

    expect(onBoardEvent).toHaveBeenCalledWith('board-ev2', 'board.status', data)
  })
})

describe('Board Manager calls through the bridge (bm.request / bm.response)', () => {
  async function connect(boardId: string) {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: boardId, hardware_id: null } as any)
    const engine = { onBridgeEvent: vi.fn().mockResolvedValue(undefined), onBoardPresence: vi.fn() } as any
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine })
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    await flush()
    return socket
  }
  const sentRequest = (socket: FakeSocket) => JSON.parse(socket.send.mock.calls.at(-1)![0])
  const answer = async (socket: FakeSocket, data: object) => {
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bm.response', data })))
    await flush()
    await flush()
  }

  it("sends the request and resolves with the bridge's answer", async () => {
    const socket = await connect('board-bm1')
    const pending = bridgeConnections.request('board-bm1', { op: 'start' }, 1000)
    const req = sentRequest(socket)
    expect(req).toMatchObject({ kind: 'bm.request', data: { op: 'start' } })
    await answer(socket, { id: req.data.id, status: 200 })
    await expect(pending).resolves.toEqual({ id: req.data.id, status: 200 })
  })

  it("ignores an answer from another board's bridge, and gives up after the timeout", async () => {
    const socket = await connect('board-bm2')
    const other = await connect('board-bm3')
    const pending = bridgeConnections.request('board-bm2', { op: 'state' }, 50)
    await answer(other, { id: sentRequest(socket).data.id, status: 200 })
    await expect(pending).resolves.toBe('timeout')
  })

  it('settles the answer while an earlier event is still being applied to the game', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-bm5', hardware_id: null } as any)
    vi.mocked(queries.insertBridgeEvent).mockClear().mockResolvedValue({ inserted: true, id: 'ev5' })
    const engine = { onBridgeEvent: vi.fn(() => new Promise(() => {})), onBoardPresence: vi.fn() } as any
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine })
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: {} })))
    const event = { v: 1, seq: 1, kind: 'takeout.started', bridge_id: 'br', boot_id: 'boot', recv_wall: new Date().toISOString(), data: {} }
    socket.emit('message', Buffer.from(JSON.stringify(event)))
    await flush()
    expect(engine.onBridgeEvent).toHaveBeenCalled()

    const pending = bridgeConnections.request('board-bm5', { op: 'start' }, 200)
    const id = sentRequest(socket).data.id
    await answer(socket, { id, status: 200 })
    await expect(pending).resolves.toEqual({ id, status: 200 })
  })

  it('settles calibration and source switch requests with their own answers', async () => {
    const socket = await connect('board-bm6')
    const reply = async (kind: string, data: object) => {
      socket.emit('message', Buffer.from(JSON.stringify({ kind, data })))
      await flush()
    }
    const calibrating = bridgeConnections.vision('board-bm6', { op: 'calibrate', cam: 1, twenty: { x: 640, y: 120 } }, 1000)
    const asked = sentRequest(socket)
    expect(asked).toMatchObject({ kind: 'vision.request', data: { op: 'calibrate', cam: 1, twenty: { x: 640, y: 120 } } })
    await reply('vision.response', { id: asked.data.id, status: 422, error: 'no board' })
    await expect(calibrating).resolves.toEqual({ id: asked.data.id, status: 422, error: 'no board' })

    const switching = bridgeConnections.switchSource('board-bm6', 'cameras', 1000)
    const told = sentRequest(socket)
    expect(told).toMatchObject({ kind: 'bridge.source', data: { source: 'cameras' } })
    await reply('bridge.source.result', { id: told.data.id })
    await expect(switching).resolves.toEqual({ id: told.data.id })
  })

  it('says the bridge disconnected when it drops before answering, offline when it is not connected', async () => {
    const socket = await connect('board-bm4')
    const pending = bridgeConnections.request('board-bm4', { op: 'camera', cam: 0 }, 10_000)
    const calibrating = bridgeConnections.vision('board-bm4', { op: 'state' }, 10_000)
    socket.emit('close')
    await expect(pending).resolves.toBe('disconnected')
    await expect(calibrating).resolves.toBe('disconnected')
    await expect(bridgeConnections.request('board-none', { op: 'start' }, 10_000)).resolves.toBe('offline')
  })
})

describe('BridgeConnections.send', () => {
  it('sends JSON to a bridge that said hello, false otherwise', () => {
    const bc = new BridgeConnections()
    const ws = { readyState: 1, OPEN: 1, close: vi.fn(), send: vi.fn() } as any
    const conn = {
      ws,
      boardDbId: null,
      hardwareBoardId: null,
      bridgeId: null,
      bootId: null,
      bmVersion: null,
      bmUrl: null,
      bridgeUpdatable: false,
      connectedAt: new Date(),
      helloReceived: false,
    }
    bc.add(conn)
    bc.register(conn, 'board-send-1')
    expect(bc.send('board-send-1', { kind: 'wled.apply' })).toBe(false)
    expect(ws.send).not.toHaveBeenCalled()

    conn.helloReceived = true
    expect(bc.send('board-send-1', { kind: 'wled.apply' })).toBe(true)
    expect(ws.send).toHaveBeenCalledWith(JSON.stringify({ kind: 'wled.apply' }))

    expect(bc.send('unknown-board', { kind: 'wled.apply' })).toBe(false)
  })
})

describe('bridge message parsing', () => {
  const envelope = {
    v: 1,
    seq: 7,
    kind: 'dart.detected',
    bridge_id: 'b',
    boot_id: 'o',
    recv_wall: '2026-10-01T10:00:00.123456789Z',
    board_id: 'hw',
    data: { a: 1 },
  }

  it('envelope accepts UTC and offset timestamps', () => {
    expect(parseEnvelope(envelope)?.seq).toBe(7)
    expect(parseEnvelope({ ...envelope, recv_wall: '2026-10-01T12:00:00+02:00' })?.seq).toBe(7)
  })

  it('envelope is null when a field the event is stored by is missing or wrong', () => {
    // An event that still says which one it is gets a warning: it's never acked, so that's its only trace
    const warn = vi.spyOn(log, 'warn').mockImplementation(() => undefined)
    for (const bad of [
      { ...envelope, v: 2 },
      { ...envelope, seq: '7' },
      { ...envelope, boot_id: undefined },
      { ...envelope, recv_wall: 'yesterday' },
      null,
      'x',
    ]) {
      expect(parseEnvelope(bad)).toBeNull()
    }
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'dart.detected' }),
      'Ignoring a bridge event whose envelope does not match the schema',
    )
    warn.mockRestore()
  })

  it('envelope keeps data as sent and board_id optional', () => {
    const { board_id: _, ...noBoard } = envelope
    const env = parseEnvelope(noBoard)
    expect(env?.data).toEqual({ a: 1 })
    expect(env?.board_id).toBeUndefined()
  })

  it('hello keeps each valid field even when another is broken', () => {
    expect(parseHello({ bridge_version: '1.2', bm_version: 3, bm_url: 'http://bm', os: 'linux', arch: 7 })).toEqual({
      bridgeVersion: '1.2',
      source: 'board-manager',
      bmVersion: null,
      bmUrl: 'http://bm',
      updatable: false,
      bmUp: null,
      os: 'linux',
      arch: null,
      level: 1,
    })
    expect(parseHello(null)).toEqual({
      bridgeVersion: null,
      source: 'board-manager',
      bmVersion: null,
      bmUrl: null,
      updatable: false,
      bmUp: null,
      os: null,
      arch: null,
      level: 1,
    })
    expect(parseHello({ updatable: true }).updatable).toBe(true)
    expect(parseHello({ updatable: 'yes' }).updatable).toBe(false)
    expect(parseHello({ level: 2 }).level).toBe(2)
    expect(parseHello({ level: 0 }).level).toBe(1)
    expect(parseHello({ source: 'cameras' }).source).toBe('cameras')
    expect(parseHello({ source: 'webcam' }).source).toBe('board-manager')
  })

  it('hello keeps only the origin of the Board Manager URL', () => {
    for (const url of [
      'http://192.168.1.5:3180/api?x=1',
      'http://192.168.1.5:3180/#frag',
      'http://192.168.1.5:3180/some/path',
      'http://192.168.1.5:3180',
    ]) {
      expect(parseHello({ bm_url: url }).bmUrl).toBe('http://192.168.1.5:3180')
    }
    expect(parseHello({ bm_url: 'https://board.local' }).bmUrl).toBe('https://board.local')
  })

  it('hello refuses a Board Manager URL that is not http(s)', () => {
    for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'gopher://x', 'not a url', '']) {
      expect(parseHello({ bridge_version: '1.2', bm_url: url })).toEqual({
        bridgeVersion: '1.2',
        source: 'board-manager',
        bmVersion: null,
        bmUrl: null,
        updatable: false,
        bmUp: null,
        os: null,
        arch: null,
        level: 1,
      })
    }
  })
})

describe('bridge updates from the bridge', () => {
  async function connect(boardId: string, version: string) {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: boardId, hardware_id: null, owner_user_id: 'owner' } as any)
    const engine = { onBridgeEvent: vi.fn(), onBoardPresence: vi.fn() } as any
    const onBoardStatus = vi.fn()
    const socket = new FakeSocket()
    handleBridgeConnection(socket as any, { token: 'tok' }, { db: {} as any, engine, bridgeUpdates: updates, onBoardStatus })
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: { bridge_version: version, updatable: true } })))
    await flush()
    return { socket, onBoardStatus }
  }
  let updates: BridgeUpdates
  beforeEach(() => {
    updates = new BridgeUpdates()
  })

  it('keeps the progress the bridge reports and pushes it to the owner, without acking it', async () => {
    updates.request('board-u1', 'v0.9.2')
    const { socket, onBoardStatus } = await connect('board-u1', 'v0.9.0')
    onBoardStatus.mockClear()
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.update.status', data: { version: 'v0.9.2', phase: 'verifying' } })))
    await flush()
    await flush()
    expect(updates.get('board-u1')).toEqual({ version: 'v0.9.2', phase: 'verifying', error: null })
    expect(onBoardStatus).toHaveBeenCalledWith('owner', 'board-u1', true)
    expect(socket.send).not.toHaveBeenCalled()
  })

  it('finishes the update when the bridge comes back with the new version', async () => {
    updates.request('board-u2', 'v0.9.2')
    updates.report('board-u2', { version: 'v0.9.2', phase: 'restarting' })
    await connect('board-u2', 'v0.9.2')
    expect(updates.get('board-u2')?.phase).toBe('done')
  })

  it('drops a status that does not match the schema', async () => {
    const { socket } = await connect('board-u3', 'v0.9.0')
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.update.status', data: { version: 'v0.9.2', phase: 'exploded' } })))
    await flush()
    await flush()
    expect(updates.get('board-u3')).toBeNull()
  })
})

describe('cameras.status from the camera source', () => {
  it('keeps the report, pushes it to the owner without acking it, drops a malformed one and forgets it when the bridge goes', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-cam', hardware_id: null, owner_user_id: 'owner' } as any)
    const cameraStatus = new CameraStatus()
    const onBoardStatus = vi.fn()
    const socket = new FakeSocket()
    handleBridgeConnection(
      socket as any,
      { token: 'tok' },
      { db: {} as any, engine: { onBridgeEvent: vi.fn(), onBoardPresence: vi.fn() } as any, cameraStatus, onBoardStatus },
    )
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: { bridge_version: 'v0.21.0' } })))
    await flush()
    onBoardStatus.mockClear()
    const data = {
      devices: [{ input: 'cam0', name: 'cam0', calibrated: true }],
      cameras: ['cam0'],
      fps: 15,
      lock: true,
      size: '1280x720',
      locks: [],
    }
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'cameras.status', data: { ...data, fps: 'fast' } })))
    await flush()
    expect(cameraStatus.get('board-cam')).toBeNull()

    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'cameras.status', data })))
    await flush()
    await flush()
    expect(cameraStatus.get('board-cam')).toEqual({ ...data, error: null, pending: false })
    expect(onBoardStatus).toHaveBeenCalledWith('owner', 'board-cam', true)
    expect(socket.send).not.toHaveBeenCalled()

    socket.emit('close')
    await flush()
    expect(cameraStatus.get('board-cam')).toBeNull()
  })
})

describe('bridge.diagnostics', () => {
  it('keeps the first report of a connection, drops one that follows too soon and one that is malformed', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-diag', hardware_id: null, owner_user_id: 'u-d' } as any)
    vi.mocked(saveDiagnostics).mockClear()
    const info = vi.spyOn(log, 'info')
    const socket = new FakeSocket()
    handleBridgeConnection(
      socket as any,
      { token: 'tok' },
      { db: {} as any, engine: { onBridgeEvent: vi.fn(), onBoardPresence: vi.fn() } as any },
    )
    const send = (data: unknown) => socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.diagnostics', data })))
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: { os: 'windows', arch: 'amd64' } })))
    await flush()
    send({ ...sampleDiagnostics, bm_flavour: 'kiosk' })
    send(sampleDiagnostics)
    send({ ...sampleDiagnostics, uptime_s: 3601 })
    await flush()
    expect(vi.mocked(saveDiagnostics).mock.calls.map(c => [c[1], c[2]])).toEqual([['board-diag', sampleDiagnostics]])
    expect(info).toHaveBeenCalledWith(expect.objectContaining({ boardId: 'board-diag', os: 'windows', arch: 'amd64' }), 'bridge connected')
    expect(info).toHaveBeenCalledWith(expect.objectContaining({ bmFlavour: 'desktop', bmFlavourFrom: 'process' }), 'bridge diagnostics')
    info.mockRestore()
  })
})

describe('a token in the URL', () => {
  it('logs the board of a bridge that still sends it, and not of one that uses the header', async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-old', hardware_id: null, owner_user_id: 'u-o' } as any)
    const warn = vi.spyOn(log, 'warn')
    for (const query of [{ token: 'tok', inUrl: true as const }, { token: 'tok' }]) {
      const socket = new FakeSocket()
      handleBridgeConnection(socket as any, query, { db: {} as any, engine: { onBridgeEvent: vi.fn(), onBoardPresence: vi.fn() } as any })
      socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: { bridge_version: '0.2.0' } })))
      await flush()
    }
    const deprecated = warn.mock.calls.filter(c => typeof c[1] === 'string' && c[1].includes('token in the URL'))
    expect(deprecated).toEqual([[{ boardId: 'board-old', bridgeVersion: '0.2.0' }, expect.any(String)]])
    warn.mockRestore()
  })
})

describe('last seen', () => {
  it("keeps the hello's source and level, and when the bridge went", async () => {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: 'board-seen', hardware_id: null, owner_user_id: 'u-s' } as any)
    vi.mocked(saveBridgeSeen).mockClear()
    const socket = new FakeSocket()
    handleBridgeConnection(
      socket as any,
      { token: 'tok' },
      { db: {} as any, engine: { onBridgeEvent: vi.fn(), onBoardPresence: vi.fn() } as any },
    )
    socket.emit(
      'message',
      Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: { os: 'linux', arch: 'arm64', source: 'cameras', level: 4 } })),
    )
    await flush()
    socket.emit('close')
    await flush()
    expect(vi.mocked(saveBridgeSeen).mock.calls.map(c => [c[1], c[3]])).toEqual([
      ['board-seen', { source: 'cameras', level: 4 }],
      ['board-seen', undefined],
    ])
  })
})

describe('bridge.telemetry', () => {
  const data = {
    sent_at: '2026-12-04T09:00:00Z',
    window_s: 60,
    counters: { bm_connects: 0, bm_disconnects: 0, ws_frames: 1, poll_frames: 0, darts: 0, refused_frames: 0, takeouts: 0 },
    takeout_ms: [],
    outbox: 0,
    logs: [],
    logs_dropped: 0,
  }
  async function connect(boardId: string) {
    vi.mocked(queries.getBoardByTokenHash).mockResolvedValue({ id: boardId, hardware_id: null, owner_user_id: 'u-t' } as any)
    vi.mocked(emitTelemetry).mockClear()
    const socket = new FakeSocket()
    handleBridgeConnection(
      socket as any,
      { token: 'tok' },
      { db: {} as any, engine: { onBridgeEvent: vi.fn(), onBoardPresence: vi.fn() } as any },
    )
    socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.hello', data: { bridge_version: '0.20.0', os: 'linux' } })))
    await flush()
    const send = async (d: unknown) => {
      socket.emit('message', Buffer.from(JSON.stringify({ kind: 'bridge.telemetry', data: d })))
      await flush()
    }
    return send
  }

  it('re-emits a batch with its source, and drops one that follows too soon or does not match', async () => {
    const send = await connect('board-tel')
    await send({ ...data, counters: { nope: 1 } })
    await send(data)
    await send(data)
    expect(vi.mocked(emitTelemetry).mock.calls).toEqual([
      [data, { boardId: 'board-tel', bridgeVersion: '0.20.0', bmVersion: null, os: 'linux', bmFlavour: null }],
    ])
  })

  it('keeps nothing while the owner turned it off, and nothing over the size cap', async () => {
    vi.mocked(telemetryEnabled).mockResolvedValueOnce(false)
    await (
      await connect('board-off')
    )(data)
    await (
      await connect('board-big')
    )({ ...data, logs: [{ at: data.sent_at, level: 'warn', msg: 'x'.repeat(MAX_TELEMETRY_BYTES) }] })
    expect(emitTelemetry).not.toHaveBeenCalled()
  })
})
