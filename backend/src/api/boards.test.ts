import '../test/authAs.js'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createFastify } from './fastify.js'
import { boardsApiPlugin } from './boards.js'
import { CameraStills } from '../camera/store.js'
import type { Session } from '../session/types.js'
import { BridgeUpdates } from '../boards/bridgeUpdate.js'
import { NO_OFFERS, type BridgeOffers } from '../boards/bridgeRelease.js'
import { BRIDGE_CHANNELS } from '../shared/bridgeChannels.js'
import { hashBoardToken } from '../boards/token.js'
import { BigScreenState } from '../boards/bigScreenState.js'
import { MotionState } from '../boards/motionState.js'
import { CameraHealthStore } from '../boards/cameraHealth.js'
import rateLimit from '@fastify/rate-limit'

const request = vi.hoisted(() => vi.fn())
const { send } = vi.hoisted(() => ({ send: vi.fn().mockReturnValue(true) }))
import { sampleDiagnostics } from '../test/diagnostics.js'
vi.mock('../db/boardDiagnostics.js', () => ({ setTelemetry: vi.fn().mockResolvedValue(undefined) }))
import { setTelemetry } from '../db/boardDiagnostics.js'
vi.mock('../bridge-gw/connections.js', () => ({
  bridgeConnections: {
    isOnline: vi.fn().mockReturnValue(false),
    get: vi.fn().mockReturnValue(undefined),
    recentEvents: vi.fn().mockReturnValue([]),
    request,
    send,
  },
}))
vi.mock('../db/queries.js', () => ({
  getBoardsByOwner: vi.fn().mockResolvedValue([]),
  gamesOnBoards: vi.fn().mockResolvedValue(new Map()),
  insertBoard: vi.fn().mockResolvedValue(undefined),
  getBoardById: vi.fn().mockResolvedValue(undefined),
  deleteBoard: vi.fn().mockResolvedValue(undefined),
  renameBoard: vi.fn().mockResolvedValue(undefined),
  setBigScreenMode: vi.fn().mockResolvedValue(undefined),
  setBridgeChannel: vi.fn().mockResolvedValue(undefined),
  claimBigScreenToken: vi.fn().mockResolvedValue(true),
  clearBigScreenToken: vi.fn().mockResolvedValue(undefined),
  hasActiveSessionOnBoard: vi.fn().mockResolvedValue(false),
}))

vi.mock('../db/boardShares.js', () => ({ usableShares: vi.fn().mockResolvedValue([]) }))
vi.mock('../db/lobbies.js', () => ({ seatedInOpenLobby: vi.fn().mockResolvedValue(false) }))

vi.mock('../flags/index.js', () => ({
  flagEnabled: vi.fn().mockResolvedValue(true),
  loadFlagUser: vi.fn().mockResolvedValue(null),
}))

import * as flags from '../flags/index.js'
import * as queries from '../db/queries.js'
import * as connections from '../bridge-gw/connections.js'
import * as shares from '../db/boardShares.js'
import * as lobbies from '../db/lobbies.js'
import * as middleware from '../auth/middleware.js'
import { BRIDGE_DISCONNECTED } from '../shared/boardErrors.js'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(flags.flagEnabled).mockResolvedValue(true)
  vi.mocked(shares.usableShares).mockResolvedValue([])
  vi.mocked(lobbies.seatedInOpenLobby).mockResolvedValue(false)
})
afterEach(() => vi.unstubAllGlobals())

function makeApp(
  opts: {
    stills?: CameraStills
    getSessionByBoard?: (boardId: string) => Session | undefined
    isLobbyMember?: (lobbyId: string, userId: string) => Promise<boolean>
    liveCameraTimeoutMs?: number
    bridgeReleases?: { offers: () => BridgeOffers }
    bridgeUpdates?: BridgeUpdates
    bigScreen?: { revoke: (boardId: string, code?: number) => void }
    bigScreenState?: BigScreenState
    motionState?: MotionState
    cameraHealth?: CameraHealthStore
  } = {},
) {
  const app = createFastify()
  app.register(boardsApiPlugin, { db: {} as any, bigScreen: { revoke: vi.fn() }, ...opts })
  return app
}

describe('GET /api/boards', () => {
  const ownedBoard = {
    id: 'board-1',
    name: 'Living Room',
    hardware_id: null,
    created_at: new Date(),
    owner_user_id: 'user-1',
    token_hash: 'hash',
    lights_enabled: true,
    light_seat_colors: null,
    light_profile_id: null,
    light_effect_overrides: null,
    light_reset: true,
    auto_start: true,
    reset_on_next: true,
    share_training_images: true,
    big_screen_mode: 'off' as const,
    big_screen_token_hash: null,
    diagnostics: null,
    diagnostics_at: null,
    telemetry_enabled: true,
    bridge_channel: 'stable' as const,
    bridge_source: null,
    bridge_level: null,
    bridge_seen_at: null,
  }

  it('returns empty array when user has no boards', async () => {
    const app = makeApp()
    const res = await app.inject({ method: 'GET', url: '/api/boards' })
    expect(res.statusCode).toBe(200)
    expect(JSON.parse(res.body).boards).toEqual([])
  })

  it('returns boards owned by user', async () => {
    vi.mocked(queries.gamesOnBoards).mockResolvedValue(new Map([['board-1', 214]]))
    vi.mocked(queries.getBoardsByOwner).mockResolvedValue([ownedBoard])
    const app = makeApp()
    const res = await app.inject({ method: 'GET', url: '/api/boards' })
    expect(res.statusCode).toBe(200)
    expect(JSON.parse(res.body).boards[0]).toMatchObject({ id: 'board-1', games: 214 })
    expect(JSON.parse(res.body).boards[0].cameraHealth).toBeNull()
  })

  it("carries the cameras' health a camera-source bridge reported, with each camera's verdict", async () => {
    vi.mocked(queries.getBoardsByOwner).mockResolvedValue([ownedBoard])
    const cameraHealth = new CameraHealthStore()
    cameraHealth.set(
      'board-1',
      {
        sent_at: '2026-01-01T10:00:00Z',
        fps: 30,
        cameras: [
          { index: 0, input: '/dev/video0', frame_age_ms: 30, darts: 4, unseen: 0, stopped: false },
          { index: 1, input: '/dev/video2', frame_age_ms: 9000, darts: 4, unseen: 4, stopped: true, error: 'device gone' },
        ],
        detector: { failures: 0 },
      },
      new Date('2026-01-01T10:00:01Z'),
    )
    const res = await makeApp({ cameraHealth }).inject({ method: 'GET', url: '/api/boards' })
    expect(res.statusCode).toBe(200)
    const health = JSON.parse(res.body).boards[0].cameraHealth
    expect(health).toMatchObject({ receivedAt: '2026-01-01T10:00:01.000Z', fps: 30, calibratedAt: null, detectorFailures: 0 })
    expect(health.cameras.map((c: { verdict: string }) => c.verdict)).toEqual(['ok', 'stopped'])
    expect(health.cameras[1].error).toBe('device gone')
  })
})

describe('POST /api/boards', () => {
  it('returns 201 with id and token (never hash)', async () => {
    const app = makeApp()
    const res = await app.inject({
      method: 'POST',
      url: '/api/boards',
      payload: { name: 'Living Room' },
    })
    expect(res.statusCode).toBe(201)
    const body = JSON.parse(res.body)
    expect(body.id).toBeDefined()
    expect(body.token).toBeDefined()
    expect(body.token).not.toContain('hash')
    expect(body).not.toHaveProperty('token_hash')
    expect(queries.insertBoard).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ owner_user_id: 'user-1', name: 'Living Room' }),
    )
  })

  it('returns 400 when name is missing', async () => {
    const app = makeApp()
    const res = await app.inject({ method: 'POST', url: '/api/boards', payload: {} })
    expect(res.statusCode).toBe(400)
  })
})

describe('DELETE /api/boards/:id', () => {
  it('cuts off big-screen token sockets with not found', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValueOnce({ id: 'board-1', owner_user_id: 'user-1' } as any)
    const revoke = vi.fn()
    const res = await makeApp({ bigScreen: { revoke } }).inject({ method: 'DELETE', url: '/api/boards/board-1' })
    expect(res.statusCode).toBe(204)
    expect(revoke).toHaveBeenCalledWith('board-1', 4404)
  })

  it('closes the kiosk window of the board', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValueOnce({ id: 'board-1', owner_user_id: 'user-1' } as any)
    send.mockClear()
    await makeApp().inject({ method: 'DELETE', url: '/api/boards/board-1' })
    expect(send).toHaveBeenCalledWith('board-1', { kind: 'bigscreen.close', data: {} })
  })

  it('returns 404 when board not found', async () => {
    const app = makeApp()
    const res = await app.inject({ method: 'DELETE', url: '/api/boards/nope' })
    expect(res.statusCode).toBe(404)
  })

  it('returns 403 when board owned by another user', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({
      id: 'board-1',
      owner_user_id: 'other-user',
    } as any)
    const app = makeApp()
    const res = await app.inject({ method: 'DELETE', url: '/api/boards/board-1' })
    expect(res.statusCode).toBe(403)
  })

  it('returns 204 on successful delete', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({
      id: 'board-1',
      owner_user_id: 'user-1',
    } as any)
    const app = makeApp()
    const res = await app.inject({ method: 'DELETE', url: '/api/boards/board-1' })
    expect(res.statusCode).toBe(204)
    expect(queries.deleteBoard).toHaveBeenCalledWith(expect.anything(), 'board-1')
  })

  it("forgets the deleted board's camera stills", async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'board-1', owner_user_id: 'user-1' } as any)
    const stills = new CameraStills()
    stills.put('board-1', 0, { bytes: Buffer.from([0xff]), contentType: 'image/jpeg', capturedAt: '2026-10-04T12:00:00Z' })
    stills.put('board-2', 0, { bytes: Buffer.from([0xff]), contentType: 'image/jpeg', capturedAt: '2026-10-04T12:00:00Z' })
    const res = await makeApp({ stills }).inject({ method: 'DELETE', url: '/api/boards/board-1' })
    expect(res.statusCode).toBe(204)
    expect(stills.versions('board-1')).toEqual([])
    expect(stills.versions('board-2')).toHaveLength(1)
  })

  it('refuses to delete a board with a game running', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({
      id: 'board-1',
      owner_user_id: 'user-1',
    } as any)
    vi.mocked(queries.hasActiveSessionOnBoard).mockResolvedValueOnce(true)
    const app = makeApp()
    const res = await app.inject({ method: 'DELETE', url: '/api/boards/board-1' })
    expect(res.statusCode).toBe(409)
    expect(queries.deleteBoard).not.toHaveBeenCalled()
  })

  it('sends people on the board to Manual in their lobbies before deleting it', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'board-1', owner_user_id: 'user-1' } as any)
    const releaseBoard = vi.fn().mockResolvedValue(undefined)
    const app = createFastify()
    app.register(boardsApiPlugin, { db: {} as any, releaseBoard, bigScreen: { revoke: vi.fn() } })
    expect((await app.inject({ method: 'DELETE', url: '/api/boards/board-1' })).statusCode).toBe(204)
    expect(releaseBoard).toHaveBeenCalledWith('board-1')
    expect(releaseBoard.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(queries.deleteBoard).mock.invocationCallOrder[0])
  })
})

describe('GET /api/boards - bridgeVersion', () => {
  it('reports bridge and Board Manager versions separately', async () => {
    vi.mocked(queries.getBoardsByOwner).mockResolvedValue([
      {
        id: 'board-1',
        name: 'Board',
        hardware_id: null,
        created_at: new Date(),
        owner_user_id: 'user-1',
        token_hash: 'hash',
        lights_enabled: true,
        light_seat_colors: null,
        light_profile_id: null,
        light_effect_overrides: null,
        light_reset: true,
        auto_start: true,
        reset_on_next: true,
        share_training_images: true,
        big_screen_mode: 'off' as const,
        big_screen_token_hash: null,
        diagnostics: null,
        diagnostics_at: null,
        telemetry_enabled: true,
        bridge_channel: 'stable' as const,
        bridge_source: null,
        bridge_level: null,
        bridge_seen_at: null,
      },
    ])
    vi.mocked(connections.bridgeConnections).isOnline.mockReturnValue(true)
    vi.mocked(connections.bridgeConnections).get.mockReturnValue({
      bridgeVersion: 'v0.4.2',
      bmVersion: '1.0.7',
      detectionSource: 'board-manager',
      bmUrl: 'http://192.168.0.109:3180',
    } as any)
    const app = makeApp()
    const res = await app.inject({ method: 'GET', url: '/api/boards' })
    expect(res.statusCode).toBe(200)
    const board = JSON.parse(res.body).boards[0]
    expect(board.bridgeVersion).toBe('v0.4.2')
    expect(board.bmVersion).toBe('1.0.7')
    expect(board.detectionSource).toBe('board-manager')
    expect(board.canSwitchSource).toBe(false)
    vi.mocked(connections.bridgeConnections).get.mockReturnValue({ bridgeLevel: 3, detectionSource: 'cameras' } as any)
    const level3 = JSON.parse((await app.inject({ method: 'GET', url: '/api/boards' })).body).boards[0]
    expect(level3.canSwitchSource).toBe(true)
  })

  it('keeps the Board Manager port in bmUrl', async () => {
    vi.mocked(queries.getBoardsByOwner).mockResolvedValue([
      {
        id: 'board-1',
        name: 'Board',
        hardware_id: null,
        created_at: new Date(),
        owner_user_id: 'user-1',
        token_hash: 'hash',
        lights_enabled: true,
        light_seat_colors: null,
        light_profile_id: null,
        light_effect_overrides: null,
        light_reset: true,
        auto_start: true,
        reset_on_next: true,
        share_training_images: true,
        big_screen_mode: 'off' as const,
        big_screen_token_hash: null,
        diagnostics: null,
        diagnostics_at: null,
        telemetry_enabled: true,
        bridge_channel: 'stable' as const,
        bridge_source: null,
        bridge_level: null,
        bridge_seen_at: null,
      },
    ])
    vi.mocked(connections.bridgeConnections).get.mockReturnValue({ bmVersion: '1.0.7', bmUrl: 'http://192.168.0.109:3180' } as any)
    const app = makeApp()
    const res = await app.inject({ method: 'GET', url: '/api/boards' })
    const board = JSON.parse(res.body).boards[0]
    expect(board.ip).toBe('192.168.0.109')
    expect(board.bmUrl).toBe('http://192.168.0.109:3180')
  })

  it('bridgeVersion is null when board is offline', async () => {
    vi.mocked(queries.getBoardsByOwner).mockResolvedValue([
      {
        id: 'board-1',
        name: 'Board',
        hardware_id: null,
        created_at: new Date(),
        owner_user_id: 'user-1',
        token_hash: 'hash',
        lights_enabled: true,
        light_seat_colors: null,
        light_profile_id: null,
        light_effect_overrides: null,
        light_reset: true,
        auto_start: true,
        reset_on_next: true,
        share_training_images: true,
        big_screen_mode: 'off' as const,
        big_screen_token_hash: null,
        diagnostics: null,
        diagnostics_at: null,
        telemetry_enabled: true,
        bridge_channel: 'stable' as const,
        bridge_source: null,
        bridge_level: null,
        bridge_seen_at: null,
      },
    ])
    vi.mocked(connections.bridgeConnections).get.mockReturnValue(undefined)
    const app = makeApp()
    const res = await app.inject({ method: 'GET', url: '/api/boards' })
    expect(JSON.parse(res.body).boards[0].bridgeVersion).toBeNull()
  })
})

describe('GET /api/boards/:id/camera/:index', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9])
  const put = (stills: CameraStills, cam = 0) =>
    stills.put('b1', cam, { bytes: jpeg, contentType: 'image/jpeg', capturedAt: '2026-10-04T12:00:00Z' })
  // A game on b1 that user-1 watches as a seat's controller, or as a member of its lobby
  const seated = {
    ownerUserId: 'host',
    seats: [{ controllerUserId: 'user-1' }],
    boardOwners: new Map(),
    lobbyId: null,
  } as unknown as Session
  const inLobby = {
    ownerUserId: 'host',
    seats: [{ controllerUserId: 'host' }],
    boardOwners: new Map(),
    lobbyId: 'l1',
  } as unknown as Session

  it('returns 404 when board not found', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue(undefined)
    const res = await makeApp().inject({ method: 'GET', url: '/api/boards/nope/camera/0' })
    expect(res.statusCode).toBe(404)
  })

  it('returns 403 to someone who neither owns the board nor watches its game', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'b1', owner_user_id: 'other' } as any)
    const stills = new CameraStills()
    put(stills)
    const notMine = {
      ownerUserId: 'host',
      seats: [{ controllerUserId: 'host' }],
      boardOwners: new Map(),
      lobbyId: 'l1',
    } as unknown as Session
    const res = await makeApp({ stills, getSessionByBoard: () => notMine, isLobbyMember: () => Promise.resolve(false) }).inject({
      method: 'GET',
      url: '/api/boards/b1/camera/0',
    })
    expect(res.statusCode).toBe(403)
  })

  it('returns 404 when the board has no still from that camera yet', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'b1', owner_user_id: 'user-1' } as any)
    const stills = new CameraStills()
    put(stills, 1)
    const res = await makeApp({ stills }).inject({ method: 'GET', url: '/api/boards/b1/camera/0' })
    expect(res.statusCode).toBe(404)
  })

  it('serves the owner the latest still without caching it', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'b1', owner_user_id: 'user-1' } as any)
    const stills = new CameraStills()
    put(stills, 2)
    const res = await makeApp({ stills }).inject({ method: 'GET', url: '/api/boards/b1/camera/2?t=1790700000000' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toBe('image/jpeg')
    expect(res.headers['cache-control']).toBe('no-store')
    expect(res.rawPayload).toEqual(jpeg)
  })

  it('serves anyone who may watch the game on the board', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'b1', owner_user_id: 'other' } as any)
    const stills = new CameraStills()
    put(stills)
    for (const [session, isLobbyMember] of [
      [seated, () => Promise.resolve(false)],
      [inLobby, (l: string, u: string) => Promise.resolve(l === 'l1' && u === 'user-1')],
    ] as const) {
      const getSessionByBoard = vi.fn().mockReturnValue(session)
      const res = await makeApp({ stills, getSessionByBoard, isLobbyMember }).inject({ method: 'GET', url: '/api/boards/b1/camera/0' })
      expect(res.statusCode).toBe(200)
      expect(getSessionByBoard).toHaveBeenCalledWith('b1')
    }
  })

  it('lets the browser keep a versioned still for good, and not one of an older version', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'b1', owner_user_id: 'user-1' } as any)
    const stills = new CameraStills()
    const old = put(stills)
    const v = put(stills)
    const res = await makeApp({ stills }).inject({ method: 'GET', url: `/api/boards/b1/camera/0?v=${v}` })
    expect(res.statusCode).toBe(200)
    expect(res.headers['cache-control']).toBe('private, max-age=31536000, immutable')
    const stale = await makeApp({ stills }).inject({ method: 'GET', url: `/api/boards/b1/camera/0?v=${old}` })
    expect(stale.headers['cache-control']).toBe('no-store')
  })

  it('serves the combined still as camera 3, and rejects a camera beyond with 400', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'b1', owner_user_id: 'user-1' } as any)
    const stills = new CameraStills()
    const v = put(stills, 3)
    const res = await makeApp({ stills }).inject({ method: 'GET', url: `/api/boards/b1/camera/3?v=${v}` })
    expect(res.statusCode).toBe(200)
    expect(res.headers['cache-control']).toBe('private, max-age=31536000, immutable')
    expect((await makeApp().inject({ method: 'GET', url: '/api/boards/b1/camera/4' })).statusCode).toBe(400)
    // The live preview is per real camera: no combined one
    expect((await makeApp().inject({ method: 'GET', url: '/api/boards/b1/camera/3/live' })).statusCode).toBe(400)
  })
})

describe('Board Manager calls, relayed by the bridge', () => {
  const owned = () => vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'b1', owner_user_id: 'user-1' } as any)
  const online = (res: object | string) => {
    vi.mocked(connections.bridgeConnections).isOnline.mockReturnValue(true)
    request.mockResolvedValue(res)
  }
  // The backend never reaches the board's network itself
  beforeEach(() =>
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('the backend must not fetch'))),
    ),
  )
  afterEach(() => expect(global.fetch).not.toHaveBeenCalled())

  it('returns 404 when board not found', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue(undefined)
    const res = await makeApp().inject({ method: 'GET', url: '/api/boards/nope/camera/0/live' })
    expect(res.statusCode).toBe(404)
  })

  it("is for the owner only: a watcher of the board's game gets 403 here, but the stored still", async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'b1', owner_user_id: 'other' } as any)
    online({ id: 'x', status: 200, image: 'AA==' })
    const stills = new CameraStills()
    stills.put('b1', 0, { bytes: Buffer.from([0xff, 0xd8]), contentType: 'image/jpeg', capturedAt: '2026-10-04T12:00:00Z' })
    const watched = {
      ownerUserId: 'host',
      seats: [{ controllerUserId: 'user-1' }],
      boardOwners: new Map(),
      lobbyId: null,
    } as unknown as Session
    const app = makeApp({ stills, getSessionByBoard: () => watched })
    expect((await app.inject({ method: 'GET', url: '/api/boards/b1/camera/0/live' })).statusCode).toBe(403)
    expect((await app.inject({ method: 'POST', url: '/api/boards/b1/start' })).statusCode).toBe(403)
    expect(request).not.toHaveBeenCalled()
    expect((await app.inject({ method: 'GET', url: '/api/boards/b1/camera/0' })).statusCode).toBe(200)
  })

  it('returns 503 when the board is offline, or its bridge does not answer (an old bridge)', async () => {
    owned()
    vi.mocked(connections.bridgeConnections).isOnline.mockReturnValue(false)
    expect((await makeApp().inject({ method: 'POST', url: '/api/boards/b1/start' })).statusCode).toBe(503)
    expect(request).not.toHaveBeenCalled()
    online('timeout')
    const res = await makeApp().inject({ method: 'POST', url: '/api/boards/b1/start' })
    expect(res.statusCode).toBe(503)
    expect(res.json().error).toMatch(/update its bridge/)
  })

  it('says the bridge disconnected when its socket closed during the call, not to update it', async () => {
    owned()
    online('disconnected')
    const res = await makeApp().inject({ method: 'POST', url: '/api/boards/b1/calibrate' })
    expect(res.statusCode).toBe(503)
    expect(res.json()).toEqual({ error: BRIDGE_DISCONNECTED })
  })

  it('asks the bridge for the command and reports the Board Manager answer', async () => {
    owned()
    online({ id: 'x', status: 200 })
    const res = await makeApp().inject({ method: 'POST', url: '/api/boards/b1/start' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ status: 200 })
    expect(request).toHaveBeenCalledWith('b1', { op: 'start' }, expect.any(Number))
    for (const op of ['stop', 'reset', 'calibrate']) {
      await makeApp().inject({ method: 'POST', url: `/api/boards/b1/${op}` })
      expect(request).toHaveBeenLastCalledWith('b1', { op }, expect.any(Number))
    }
  })

  it('reports a Board Manager rejection as 502', async () => {
    owned()
    online({ id: 'x', status: 500 })
    const res = await makeApp().inject({ method: 'POST', url: '/api/boards/b1/reset' })
    expect(res.statusCode).toBe(502)
    expect(res.json().error).toMatch(/Board Manager answered 500/)
  })

  it("keeps the bridge's error to itself: it names hosts on the board's network", async () => {
    owned()
    online({ id: 'x', error: 'dial tcp 10.0.0.7:3180: connect: connection refused' })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const res = await makeApp().inject({ method: 'POST', url: '/api/boards/b1/start' })
    warn.mockRestore()
    expect(res.statusCode).toBe(502)
    expect(res.json()).toEqual({ error: 'Board Manager request failed' })
  })

  it("passes on the Board Manager's state", async () => {
    owned()
    online({ id: 'x', status: 200, state: { status: 'Throw', running: true, event: 'Started', extra: 1 } })
    const res = await makeApp().inject({ method: 'GET', url: '/api/boards/b1/status' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ status: 'Throw', running: true, event: 'Started' })
    expect(request).toHaveBeenCalledWith('b1', { op: 'state' }, expect.any(Number))
  })

  it('serves the owner the raw frame the bridge fetched, uncached', async () => {
    owned()
    const frame = Buffer.from([0xff, 0xd8, 0xff, 0xe0])
    online({ id: 'x', status: 200, image: frame.toString('base64') })
    const res = await makeApp().inject({ method: 'GET', url: '/api/boards/b1/camera/1/live?t=1790700000000' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toBe('image/jpeg')
    expect(res.headers['cache-control']).toBe('no-store')
    expect(res.rawPayload).toEqual(frame)
    expect(request).toHaveBeenCalledWith('b1', { op: 'camera', cam: 1 }, expect.any(Number))
  })

  it('returns 502 when the camera did not answer with an image', async () => {
    owned()
    online({ id: 'x', status: 400 })
    expect((await makeApp().inject({ method: 'GET', url: '/api/boards/b1/camera/1/live' })).statusCode).toBe(502)
  })
})

describe('board commands on a shared board', () => {
  const board = { id: 'b1', owner_user_id: 'owner' }
  const shared = () =>
    vi.mocked(shares.usableShares).mockResolvedValue([{ id: 'b1', name: 'Garage', owner_user_id: 'owner', owner_name: 'Owner' }])
  // user-1 is the signed-in friend (test/authAs.ts)
  const game = (seat: Partial<{ userId: string | null; controllerUserId: string; boardId: string | null }>) =>
    ({ seats: [{ userId: null, controllerUserId: 'owner', boardId: 'b1', ...seat }] }) as unknown as Session
  const run = (app: ReturnType<typeof makeApp>, op: string) => app.inject({ method: 'POST', url: `/api/boards/b1/${op}` })
  beforeEach(() => {
    vi.mocked(queries.getBoardById).mockResolvedValue(board as any)
    vi.mocked(connections.bridgeConnections).isOnline.mockReturnValue(true)
    request.mockResolvedValue({ id: 'x', status: 200, state: { status: 'Throw', running: true, event: null } })
  })

  it('a friend playing a seat at it in its running game runs every command and reads its status', async () => {
    shared()
    const app = makeApp({ getSessionByBoard: () => game({ userId: 'user-1' }) })
    for (const op of ['start', 'stop', 'reset', 'calibrate']) {
      expect((await run(app, op)).statusCode).toBe(200)
      expect(request).toHaveBeenLastCalledWith('b1', { op }, expect.any(Number))
    }
    expect((await app.inject({ method: 'GET', url: '/api/boards/b1/status' })).statusCode).toBe(200)
  })

  it("a friend controlling a guest's seat at it counts as playing at it", async () => {
    shared()
    expect((await run(makeApp({ getSessionByBoard: () => game({ controllerUserId: 'user-1' }) }), 'reset')).statusCode).toBe(200)
  })

  it('a friend sitting at it in an open lobby runs its commands', async () => {
    shared()
    vi.mocked(lobbies.seatedInOpenLobby).mockResolvedValue(true)
    expect((await run(makeApp(), 'start')).statusCode).toBe(200)
    expect(lobbies.seatedInOpenLobby).toHaveBeenCalledWith(expect.anything(), 'b1', 'user-1')
  })

  it('a share alone is not enough: no seat, or a seat at another board, gets 403', async () => {
    shared()
    expect((await run(makeApp(), 'start')).statusCode).toBe(403)
    expect((await run(makeApp({ getSessionByBoard: () => game({ userId: 'someone' }) }), 'start')).statusCode).toBe(403)
    expect((await run(makeApp({ getSessionByBoard: () => game({ userId: 'user-1', boardId: 'b2' }) }), 'start')).statusCode).toBe(403)
    expect((await makeApp().inject({ method: 'GET', url: '/api/boards/b1/status' })).statusCode).toBe(403)
    expect(request).not.toHaveBeenCalled()
  })

  it('a seat without a share (a stranger, or the share ended) gets 403, and so does a friend without the flag', async () => {
    vi.mocked(lobbies.seatedInOpenLobby).mockResolvedValue(true)
    const app = makeApp({ getSessionByBoard: () => game({ userId: 'user-1' }) })
    expect((await run(app, 'start')).statusCode).toBe(403)
    shared()
    vi.mocked(flags.flagEnabled).mockResolvedValue(false)
    expect((await run(app, 'start')).statusCode).toBe(403)
    expect(request).not.toHaveBeenCalled()
  })

  it('caps the commands per board, whoever presses them', async () => {
    shared()
    const app = createFastify()
    await app.register(rateLimit, { global: false })
    await app.register(boardsApiPlugin, {
      db: {} as any,
      bigScreen: { revoke: vi.fn() },
      getSessionByBoard: () => game({ userId: 'user-1' }),
    })
    for (let i = 0; i < 20; i++) expect((await run(app, 'reset')).statusCode).toBe(200)
    expect((await run(app, 'reset')).statusCode).toBe(429)
  })
})

describe('PATCH /api/boards/:id', () => {
  const row = {
    id: 'board-1',
    name: 'Board',
    hardware_id: null,
    created_at: new Date() as any,
    owner_user_id: 'user-1',
    token_hash: 'hash',
    lights_enabled: true,
    light_seat_colors: null,
    light_profile_id: null,
    light_effect_overrides: null,
    light_reset: true,
    auto_start: true,
    reset_on_next: true,
    share_training_images: true,
    big_screen_mode: 'off' as const,
    big_screen_token_hash: null,
    diagnostics: null,
    diagnostics_at: null,
    telemetry_enabled: true,
    bridge_channel: 'stable' as const,
    bridge_source: null,
    bridge_level: null,
    bridge_seen_at: null,
  }

  it('renames an owned board', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue(row)
    const app = makeApp()
    const res = await app.inject({ method: 'PATCH', url: '/api/boards/board-1', payload: { name: '  Garage ' } })
    expect(res.statusCode).toBe(200)
    expect(queries.renameBoard).toHaveBeenCalledWith(expect.anything(), 'board-1', 'Garage')
  })

  it('rejects an empty name', async () => {
    const app = makeApp()
    const res = await app.inject({ method: 'PATCH', url: '/api/boards/board-1', payload: { name: ' ' } })
    expect(res.statusCode).toBe(400)
  })

  it("returns 403 for another user's board", async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ ...row, owner_user_id: 'user-2' })
    const app = makeApp()
    const res = await app.inject({ method: 'PATCH', url: '/api/boards/board-1', payload: { name: 'X' } })
    expect(res.statusCode).toBe(403)
    expect(queries.renameBoard).not.toHaveBeenCalled()
  })
})

describe('PATCH /api/boards/:id/big-screen', () => {
  const row = {
    id: 'b1',
    name: 'Board',
    hardware_id: null,
    created_at: new Date() as any,
    owner_user_id: 'user-1',
    token_hash: 'hash',
    lights_enabled: true,
    light_seat_colors: null,
    light_profile_id: null,
    light_effect_overrides: null,
    light_reset: true,
    auto_start: true,
    reset_on_next: true,
    share_training_images: true,
    big_screen_mode: 'off' as const,
    big_screen_token_hash: null,
    diagnostics: null,
    diagnostics_at: null,
    telemetry_enabled: true,
    bridge_channel: 'stable' as const,
    bridge_source: null,
    bridge_level: null,
    bridge_seen_at: null,
  }
  const patch = (app: ReturnType<typeof makeApp>, payload: unknown) =>
    app.inject({ method: 'PATCH', url: '/api/boards/b1/big-screen', payload: payload as any })

  it('sets the mode', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue(row)
    const res = await patch(makeApp(), { mode: 'auto' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ id: 'b1', mode: 'auto' })
    expect(queries.setBigScreenMode).toHaveBeenCalledWith(expect.anything(), 'b1', 'auto')
    expect(queries.clearBigScreenToken).not.toHaveBeenCalled()
  })

  it('cuts off open token sockets when turned off, not for other modes', async () => {
    send.mockClear()
    vi.mocked(queries.getBoardById).mockResolvedValue(row)
    const revoke = vi.fn()
    await patch(makeApp({ bigScreen: { revoke } }), { mode: 'auto' })
    expect(revoke).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
    vi.mocked(connections.bridgeConnections).isOnline.mockReturnValueOnce(true)
    await patch(makeApp({ bigScreen: { revoke } }), { mode: 'off' })
    expect(revoke).toHaveBeenCalledWith('b1', undefined)
    expect(send).toHaveBeenCalledWith('b1', { kind: 'bigscreen.close', data: {} })
  })

  it('turning off also drops the token', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue(row)
    const res = await patch(makeApp(), { mode: 'off' })
    expect(res.statusCode).toBe(200)
    expect(queries.setBigScreenMode).toHaveBeenCalledWith(expect.anything(), 'b1', 'off')
    expect(queries.clearBigScreenToken).toHaveBeenCalledWith(expect.anything(), 'b1')
  })

  it('rejects an unknown mode', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue(row)
    expect((await patch(makeApp(), { mode: 'sideways' })).statusCode).toBe(400)
  })

  it("returns 403 for another user's board", async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ ...row, owner_user_id: 'user-2' })
    expect((await patch(makeApp(), { mode: 'auto' })).statusCode).toBe(403)
    expect(queries.setBigScreenMode).not.toHaveBeenCalled()
  })

  it('lists the setting on each board', async () => {
    vi.mocked(queries.getBoardsByOwner).mockResolvedValue([row])
    const res = await makeApp().inject({ method: 'GET', url: '/api/boards' })
    expect(res.json().boards[0].bigScreen).toEqual({ mode: 'off', running: false, helper: false })
  })

  it('lists what the bridge reported', async () => {
    vi.mocked(queries.getBoardsByOwner).mockResolvedValue([row])
    const bigScreenState = new BigScreenState()
    bigScreenState.set('b1', { helper: true, running: true })
    const res = await makeApp({ bigScreenState }).inject({ method: 'GET', url: '/api/boards' })
    expect(res.json().boards[0].bigScreen).toEqual({ mode: 'off', running: true, helper: true })
  })

  describe('start and stop', () => {
    const post = (app: ReturnType<typeof makeApp>, op: 'start' | 'stop') =>
      app.inject({ method: 'POST', url: `/api/boards/b1/big-screen/${op}` })
    const manual = { ...row, big_screen_mode: 'manual' as const }
    beforeEach(() => vi.stubEnv('PUBLIC_URL', 'https://dart.test'))
    const online = () => vi.mocked(connections.bridgeConnections).isOnline.mockReturnValue(true)

    it('start stores the hash of a new token and sends the page link', async () => {
      vi.mocked(queries.getBoardById).mockResolvedValue(manual)
      online()
      const res = await post(makeApp(), 'start')
      expect(res.statusCode).toBe(200)
      expect(res.json()).toEqual({ running: true })
      const msg = send.mock.calls[0][1]
      expect(msg.kind).toBe('bigscreen.open')
      const [, token] = msg.data.url.split('#/big-screen/b1?k=')
      expect(token).toMatch(/^[0-9a-f]{64}$/)
      const hash = vi.mocked(queries.claimBigScreenToken).mock.calls[0][2]
      expect(hash).toBe(hashBoardToken(token))
    })

    it('start is refused when the owner lacks the flag, with nothing minted or sent', async () => {
      vi.mocked(queries.getBoardById).mockResolvedValue(manual)
      online()
      vi.mocked(flags.flagEnabled).mockResolvedValueOnce(false)
      expect((await post(makeApp(), 'start')).statusCode).toBe(403)
      expect(send).not.toHaveBeenCalled()
      expect(queries.claimBigScreenToken).not.toHaveBeenCalled()
    })

    it('stop closes the window, drops the token and cuts open sockets', async () => {
      vi.mocked(queries.getBoardById).mockResolvedValue(manual)
      online()
      const revoke = vi.fn()
      const res = await post(makeApp({ bigScreen: { revoke } }), 'stop')
      expect(res.json()).toEqual({ running: false })
      expect(send).toHaveBeenCalledWith('b1', { kind: 'bigscreen.close', data: {} })
      expect(queries.clearBigScreenToken).toHaveBeenCalledWith(expect.anything(), 'b1')
      expect(revoke).toHaveBeenCalledWith('b1', undefined)
    })

    it.each(['start', 'stop'] as const)('%s is 409 while the mode is off', async op => {
      vi.mocked(queries.getBoardById).mockResolvedValue(row)
      online()
      expect((await post(makeApp(), op)).statusCode).toBe(409)
      expect(send).not.toHaveBeenCalled()
    })

    it('start is 409 when the mode was switched off meanwhile, sending nothing', async () => {
      vi.mocked(queries.getBoardById).mockResolvedValue(manual)
      online()
      vi.mocked(queries.claimBigScreenToken).mockResolvedValueOnce(false)
      const revoke = vi.fn()
      expect((await post(makeApp({ bigScreen: { revoke } }), 'start')).statusCode).toBe(409)
      expect(send).not.toHaveBeenCalled()
      expect(revoke).not.toHaveBeenCalled()
    })

    it('a failed send rolls back only its own token', async () => {
      vi.mocked(queries.getBoardById).mockResolvedValue(manual)
      online()
      send.mockReturnValueOnce(false)
      expect((await post(makeApp(), 'start')).statusCode).toBe(409)
      const hash = vi.mocked(queries.claimBigScreenToken).mock.calls[0][2]
      expect(queries.clearBigScreenToken).toHaveBeenCalledWith(expect.anything(), 'b1', hash)
    })

    it('start is 409 while the bridge is offline', async () => {
      vi.mocked(queries.getBoardById).mockResolvedValue(manual)
      vi.mocked(connections.bridgeConnections).isOnline.mockReturnValue(false)
      expect((await post(makeApp(), 'start')).statusCode).toBe(409)
      expect(send).not.toHaveBeenCalled()
    })

    it('stop still drops the token and cuts sockets while the bridge is offline', async () => {
      vi.mocked(queries.getBoardById).mockResolvedValue(manual)
      vi.mocked(connections.bridgeConnections).isOnline.mockReturnValue(false)
      const revoke = vi.fn()
      const res = await post(makeApp({ bigScreen: { revoke } }), 'stop')
      expect(res.statusCode).toBe(200)
      expect(res.json()).toEqual({ running: false })
      expect(queries.clearBigScreenToken).toHaveBeenCalledWith(expect.anything(), 'b1')
      expect(revoke).toHaveBeenCalledWith('b1', undefined)
    })

    it('start cuts the old token sockets before sending the new link', async () => {
      vi.mocked(queries.getBoardById).mockResolvedValue(manual)
      online()
      const revoke = vi.fn()
      await post(makeApp({ bigScreen: { revoke } }), 'start')
      expect(revoke).toHaveBeenCalledWith('b1')
      expect(revoke.mock.invocationCallOrder[0]).toBeLessThan(send.mock.invocationCallOrder[0])
    })

    it('start is 409 without a public URL, minting nothing', async () => {
      vi.mocked(queries.getBoardById).mockResolvedValue(manual)
      online()
      vi.stubEnv('PUBLIC_URL', '')
      vi.stubEnv('BETTER_AUTH_URL', '')
      expect((await post(makeApp(), 'start')).statusCode).toBe(409)
      expect(send).not.toHaveBeenCalled()
      expect(queries.claimBigScreenToken).not.toHaveBeenCalled()
      vi.unstubAllEnvs()
    })

    it.each(['start', 'stop'] as const)("%s is 403 on another user's board", async op => {
      vi.mocked(queries.getBoardById).mockResolvedValue({ ...manual, owner_user_id: 'user-2' })
      expect((await post(makeApp(), op)).statusCode).toBe(403)
    })
  })
})

describe('GET /api/boards/:id/events', () => {
  const row = {
    id: 'board-1',
    name: 'Board',
    hardware_id: null,
    created_at: new Date() as any,
    owner_user_id: 'user-1',
    token_hash: 'hash',
    lights_enabled: true,
    light_seat_colors: null,
    light_profile_id: null,
    light_effect_overrides: null,
    light_reset: true,
    auto_start: true,
    reset_on_next: true,
    share_training_images: true,
    big_screen_mode: 'off' as const,
    big_screen_token_hash: null,
    diagnostics: null,
    diagnostics_at: null,
    telemetry_enabled: true,
    bridge_channel: 'stable' as const,
    bridge_source: null,
    bridge_level: null,
    bridge_seen_at: null,
  }

  it('returns the recent event feed', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue(row)
    const ev = { at: '2026-09-29T19:14:08Z', kind: 'takeout.started' as const, data: {} }
    vi.mocked(connections.bridgeConnections).recentEvents.mockReturnValue([ev])
    const app = makeApp()
    const res = await app.inject({ method: 'GET', url: '/api/boards/board-1/events' })
    expect(res.statusCode).toBe(200)
    expect(JSON.parse(res.body).events).toEqual([ev])
  })

  it("returns 403 for another user's board", async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ ...row, owner_user_id: 'user-2' })
    const app = makeApp()
    const res = await app.inject({ method: 'GET', url: '/api/boards/board-1/events' })
    expect(res.statusCode).toBe(403)
  })
})

describe('GET /api/boards/:id/motion', () => {
  const row = { id: 'board-1', name: 'Board', owner_user_id: 'user-1' } as any
  const get = (motionState: MotionState) => makeApp({ motionState }).inject({ method: 'GET', url: '/api/boards/board-1/motion' })

  it('shows the last state while the bridge is online, unknown (null) when it said nothing or is offline', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue(row)
    const motionState = new MotionState()
    vi.mocked(connections.bridgeConnections).isOnline.mockReturnValue(true)
    expect(JSON.parse((await get(motionState)).body)).toEqual({ motion: null })

    motionState.set('board-1', { state: 'hand' }, '2026-01-01T10:00:00.000Z')
    expect(JSON.parse((await get(motionState)).body)).toEqual({ motion: { state: 'hand', since: '2026-01-01T10:00:00.000Z' } })

    vi.mocked(connections.bridgeConnections).isOnline.mockReturnValue(false)
    expect(JSON.parse((await get(motionState)).body)).toEqual({ motion: null })
  })

  it("returns 403 for another user's board", async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ ...row, owner_user_id: 'user-2' })
    expect((await get(new MotionState())).statusCode).toBe(403)
  })
})

describe('GET /api/boards/:id/diagnostics', () => {
  const row = {
    id: 'board-1',
    name: 'Board',
    owner_user_id: 'user-1',
    diagnostics: null,
    diagnostics_at: null,
    telemetry_enabled: true,
    bridge_channel: 'stable' as const,
    bridge_source: null,
    bridge_level: null,
    bridge_seen_at: null,
  } as any
  const get = () => makeApp().inject({ method: 'GET', url: '/api/boards/board-1/diagnostics' })

  it('answers the kept report, also while offline, and none before a bridge sent one', async () => {
    vi.mocked(connections.bridgeConnections).isOnline.mockReturnValue(false)
    vi.mocked(queries.getBoardById).mockResolvedValue(row)
    expect((await get()).json()).toEqual({ online: false, receivedAt: null, clockSkewS: null, telemetry: true })

    const diagnostics = { ...sampleDiagnostics, sent_at: '2026-12-04T08:15:00.000Z' }
    vi.mocked(queries.getBoardById).mockResolvedValue({
      ...row,
      diagnostics,
      diagnostics_at: new Date('2026-12-04T08:00:00Z'),
      telemetry_enabled: false,
    })
    expect((await get()).json()).toEqual({
      online: false,
      receivedAt: '2026-12-04T08:00:00.000Z',
      clockSkewS: 900,
      telemetry: false,
      diagnostics,
    })
  })

  it('lets the owner turn the telemetry off and on', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue(row)
    const res = await makeApp().inject({ method: 'PATCH', url: '/api/boards/board-1/telemetry', payload: { telemetry: false } })
    expect(res.json()).toEqual({ telemetry: false })
    expect(setTelemetry).toHaveBeenCalledWith(expect.anything(), 'board-1', false)
    vi.mocked(queries.getBoardById).mockResolvedValue({ ...row, owner_user_id: 'user-2' })
    expect(
      (await makeApp().inject({ method: 'PATCH', url: '/api/boards/board-1/telemetry', payload: { telemetry: true } })).statusCode,
    ).toBe(403)
  })

  it("returns 403 for another user's board", async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ ...row, owner_user_id: 'user-2' })
    expect((await get()).statusCode).toBe(403)
  })
})

describe('boards: spec enforcement', () => {
  const board = {
    id: 'board-1',
    name: 'Board',
    hardware_id: null,
    created_at: new Date('2026-08-12T10:00:00Z') as any,
    owner_user_id: 'user-1',
    token_hash: 'hash',
    lights_enabled: true,
    light_seat_colors: null,
    light_profile_id: null,
    light_effect_overrides: null,
    light_reset: true,
    auto_start: true,
    reset_on_next: true,
    share_training_images: true,
    big_screen_mode: 'off' as const,
    big_screen_token_hash: null,
    diagnostics: null,
    diagnostics_at: null,
    telemetry_enabled: true,
    bridge_channel: 'stable' as const,
    bridge_source: null,
    bridge_level: null,
    bridge_seen_at: null,
  }

  it('checks auth before the body: signed-out + invalid body is 401, not 400', async () => {
    vi.mocked(middleware.requireAuth).mockImplementationOnce((_req: any, reply: any) => {
      reply.code(401).send({ error: 'unauthorized' })
    })
    const res = await makeApp().inject({ method: 'POST', url: '/api/boards', payload: { bogus: true } })
    expect(res.statusCode).toBe(401)
  })

  it('rejects a whitespace-only name on rename with 400', async () => {
    const res = await makeApp().inject({ method: 'PATCH', url: '/api/boards/board-1', payload: { name: '  ' } })
    expect(res.statusCode).toBe(400)
  })

  it('rejects a non-numeric camera index with 400', async () => {
    const res = await makeApp().inject({ method: 'GET', url: '/api/boards/board-1/camera/abc' })
    expect(res.statusCode).toBe(400)
  })

  it('lists boards with createdAt as an ISO timestamp', async () => {
    vi.mocked(queries.getBoardsByOwner).mockResolvedValue([board])
    const res = await makeApp().inject({ method: 'GET', url: '/api/boards' })
    expect(res.statusCode).toBe(200)
    expect(JSON.parse(res.body).boards[0].createdAt).toBe('2026-08-12T10:00:00.000Z')
  })
})

describe('PATCH /api/boards/:id/bridge-channel', () => {
  const patch = (channel: string) => makeApp().inject({ method: 'PATCH', url: '/api/boards/board-1/bridge-channel', payload: { channel } })

  it.each(BRIDGE_CHANNELS.map(c => c.id))("sets the owner's board's channel to %s", async id => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'board-1', owner_user_id: 'user-1' } as any)
    const res = await patch(id)
    expect(res.statusCode).toBe(200)
    expect(JSON.parse(res.body)).toEqual({ channel: id })
    expect(queries.setBridgeChannel).toHaveBeenCalledWith(expect.anything(), 'board-1', id)
  })

  it('refuses an unknown channel, a board of someone else, and a user without the flag', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'board-1', owner_user_id: 'someone-else' } as any)
    expect((await patch('nightly')).statusCode).toBe(400)
    expect((await patch('early')).statusCode).toBe(403)
    vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'board-1', owner_user_id: 'user-1' } as any)
    vi.mocked(flags.flagEnabled).mockResolvedValue(false)
    expect((await patch('early')).statusCode).toBe(404)
    expect(queries.setBridgeChannel).not.toHaveBeenCalled()
  })
})

describe('POST /api/boards/:id/bridge-update', () => {
  const ownBoard = (channel = 'stable') =>
    vi.mocked(queries.getBoardById).mockResolvedValue({
      id: 'board-1',
      name: 'Board',
      hardware_id: null,
      created_at: new Date(),
      owner_user_id: 'user-1',
      token_hash: 'hash',
      lights_enabled: true,
      light_seat_colors: null,
      light_profile_id: null,
      light_effect_overrides: null,
      light_reset: true,
      auto_start: true,
      reset_on_next: true,
      share_training_images: true,
      big_screen_mode: 'off' as const,
      big_screen_token_hash: null,
      diagnostics: null,
      diagnostics_at: null,
      telemetry_enabled: true,
      bridge_channel: channel,
      bridge_source: null,
      bridge_level: null,
      bridge_seen_at: null,
    })
  const bridge = (conn: object) =>
    vi.mocked(connections.bridgeConnections).get.mockReturnValue({ helloReceived: true, bridgeUpdatable: true, ...conn } as any)
  const post = (app: ReturnType<typeof makeApp>) => app.inject({ method: 'POST', url: '/api/boards/board-1/bridge-update' })
  const offering = (v: string | null) => ({
    offers: () => ({ ...NO_OFFERS, level1: v ? { version: v, tag: v } : null }),
  })
  const channels: BridgeOffers = {
    level1: null,
    level2: { stable: { version: 'v0.20.3', tag: 'bridge-v0.20.3' }, early: { version: 'v0.21.0', tag: 'bridge-v0.21.0' } },
    channelOf: new Map([
      ['v0.20.3', 'stable'],
      ['v0.21.0', 'early'],
    ]),
  }

  it('sends the bridge the offered version and reports the update in the list', async () => {
    ownBoard()
    bridge({ bridgeVersion: 'v0.9.0' })
    vi.mocked(queries.getBoardsByOwner).mockResolvedValue([(await queries.getBoardById({} as any, 'board-1'))!])
    const updates = new BridgeUpdates()
    const app = makeApp({ bridgeReleases: offering('v0.9.2'), bridgeUpdates: updates })

    const list = JSON.parse((await app.inject({ method: 'GET', url: '/api/boards' })).body)
    expect(list.boards[0].bridgeUpdate).toEqual({ available: 'v0.9.2', updatable: true, channel: null })
    expect(list.boards[0].bridgeChannel).toBe('stable')

    const res = await post(app)
    expect(res.statusCode).toBe(202)
    expect(JSON.parse(res.body)).toEqual({ version: 'v0.9.2', phase: 'requested', error: null })
    expect(send).toHaveBeenCalledWith('board-1', { kind: 'bridge.update', data: { version: 'v0.9.2' } })

    const again = await post(app)
    expect(again.statusCode).toBe(409)
    const after = JSON.parse((await app.inject({ method: 'GET', url: '/api/boards' })).body)
    expect(after.boards[0].bridgeUpdate.status.phase).toBe('requested')
  })

  it('sends a level 2 bridge the bridge release and its tag', async () => {
    ownBoard()
    bridge({ bridgeVersion: 'v0.20.0', bridgeLevel: 2 })
    const offers = { ...channels, level1: { version: 'v0.20.0', tag: 'v0.20.0' } }
    const res = await post(makeApp({ bridgeReleases: { offers: () => offers }, bridgeUpdates: new BridgeUpdates() }))
    expect(res.statusCode).toBe(202)
    expect(send).toHaveBeenCalledWith('board-1', { kind: 'bridge.update', data: { version: 'v0.20.3', tag: 'bridge-v0.20.3' } })
  })

  it("sends an early access board the channel's release", async () => {
    ownBoard('early')
    bridge({ bridgeVersion: 'v0.20.0', bridgeLevel: 2 })
    const res = await post(makeApp({ bridgeReleases: { offers: () => channels }, bridgeUpdates: new BridgeUpdates() }))
    expect(res.statusCode).toBe(202)
    expect(send).toHaveBeenCalledWith('board-1', { kind: 'bridge.update', data: { version: 'v0.21.0', tag: 'bridge-v0.21.0' } })
  })

  it('offers a board whose stored channel is no longer in the list the default one', async () => {
    ownBoard('retired')
    bridge({ bridgeVersion: 'v0.20.0', bridgeLevel: 2 })
    vi.mocked(queries.getBoardsByOwner).mockResolvedValue([(await queries.getBoardById({} as any, 'board-1'))!])
    const app = makeApp({ bridgeReleases: { offers: () => channels }, bridgeUpdates: new BridgeUpdates() })
    const list = JSON.parse((await app.inject({ method: 'GET', url: '/api/boards' })).body)
    expect(list.boards[0]).toMatchObject({ bridgeChannel: 'stable', bridgeUpdate: { available: 'v0.20.3' } })
  })

  it('offers an early access board stable once its owner lost bridge.channels.enabled', async () => {
    ownBoard('early')
    vi.mocked(flags.flagEnabled).mockResolvedValue(false)
    bridge({ bridgeVersion: 'v0.20.0', bridgeLevel: 2 })
    vi.mocked(queries.getBoardsByOwner).mockResolvedValue([(await queries.getBoardById({} as any, 'board-1'))!])
    const app = makeApp({ bridgeReleases: { offers: () => channels }, bridgeUpdates: new BridgeUpdates() })
    const list = JSON.parse((await app.inject({ method: 'GET', url: '/api/boards' })).body)
    expect(list.boards[0].bridgeChannel).toBe('stable')
    expect(list.boards[0].bridgeUpdate.available).toBe('v0.20.3')
    expect((await post(app)).statusCode).toBe(202)
    expect(send).toHaveBeenCalledWith('board-1', { kind: 'bridge.update', data: { version: 'v0.20.3', tag: 'bridge-v0.20.3' } })
  })

  it('never offers a stable board on an early access build an older release', async () => {
    ownBoard('stable')
    bridge({ bridgeVersion: 'v0.21.0', bridgeLevel: 2 })
    vi.mocked(queries.getBoardsByOwner).mockResolvedValue([(await queries.getBoardById({} as any, 'board-1'))!])
    const app = makeApp({ bridgeReleases: { offers: () => channels }, bridgeUpdates: new BridgeUpdates() })
    const list = JSON.parse((await app.inject({ method: 'GET', url: '/api/boards' })).body)
    expect(list.boards[0].bridgeUpdate).toMatchObject({ available: null, channel: 'early' })
    expect((await post(app)).statusCode).toBe(409)
  })

  it('refuses when there is nothing to update to', async () => {
    ownBoard()
    for (const [bridgeVersion, offered] of [
      ['v0.9.2', 'v0.9.2'],
      ['v0.10.0', 'v0.9.2'],
      ['dev+abc', 'v0.9.2'],
      ['v0.9.0', null],
    ] as const) {
      bridge({ bridgeVersion })
      const res = await post(makeApp({ bridgeReleases: offering(offered), bridgeUpdates: new BridgeUpdates() }))
      expect(res.statusCode).toBe(409)
    }
    expect(send).not.toHaveBeenCalled()
  })

  it('refuses a bridge that cannot update itself, and an offline one', async () => {
    ownBoard()
    bridge({ bridgeVersion: 'v0.9.0', bridgeUpdatable: false })
    const app = makeApp({ bridgeReleases: offering('v0.9.2'), bridgeUpdates: new BridgeUpdates() })
    expect((await post(app)).statusCode).toBe(409)
    vi.mocked(connections.bridgeConnections).get.mockReturnValue(undefined)
    expect((await post(app)).statusCode).toBe(503)
    expect(send).not.toHaveBeenCalled()
  })

  it('is for the owner only', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'board-1', owner_user_id: 'someone-else' } as any)
    bridge({ bridgeVersion: 'v0.9.0' })
    const res = await post(makeApp({ bridgeReleases: offering('v0.9.2'), bridgeUpdates: new BridgeUpdates() }))
    expect(res.statusCode).toBe(403)
    expect(send).not.toHaveBeenCalled()
  })
})
