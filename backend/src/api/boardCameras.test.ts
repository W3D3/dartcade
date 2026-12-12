import '../test/authAs.js'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createFastify } from './fastify.js'
import { boardsApiPlugin } from './boards.js'
import { CameraStatus } from '../boards/cameraStatus.js'

const { send, isOnline } = vi.hoisted(() => ({ send: vi.fn().mockReturnValue(true), isOnline: vi.fn().mockReturnValue(true) }))
vi.mock('../bridge-gw/connections.js', () => ({ bridgeConnections: { isOnline, send } }))
vi.mock('../db/queries.js', () => ({ getBoardById: vi.fn() }))
vi.mock('../flags/index.js', () => ({ flagEnabled: vi.fn().mockResolvedValue(true), loadFlagUser: vi.fn().mockResolvedValue(null) }))

import * as flags from '../flags/index.js'
import * as queries from '../db/queries.js'
import * as connections from '../bridge-gw/connections.js'

beforeEach(() => vi.clearAllMocks())

const makeApp = (opts: { cameraStatus?: CameraStatus } = {}) => {
  const app = createFastify()
  app.register(boardsApiPlugin, { db: {} as any, bigScreen: { revoke: vi.fn() }, ...opts })
  return app
}

describe("the camera source's cameras", () => {
  const row = { id: 'board-1', name: 'Board', owner_user_id: 'user-1' } as any
  const report = {
    devices: [
      { input: '/dev/v4l/by-path/a', name: 'a', calibrated: true },
      { input: '/dev/v4l/by-path/webcam', name: 'webcam', calibrated: false },
    ],
    cameras: ['/dev/v4l/by-path/a'],
    fps: 30,
    lock: true,
    size: '1280x720',
    locks: [{ input: '/dev/v4l/by-path/a', summary: 'set: exposure' }],
  }
  const settings = { cameras: ['/dev/v4l/by-path/a'], fps: 15, lock: false, size: '1280x720' }
  const get = (app: ReturnType<typeof makeApp>) => app.inject({ method: 'GET', url: '/api/boards/board-1/cameras' })
  const put = (app: ReturnType<typeof makeApp>, payload: object = settings) =>
    app.inject({ method: 'PUT', url: '/api/boards/board-1/cameras', payload })
  const online = (on: boolean) => vi.mocked(connections.bridgeConnections).isOnline.mockReturnValue(on)

  it('shows what the bridge reported, sends a change and stays pending until it reports again', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue(row)
    online(true)
    const cameraStatus = new CameraStatus()
    const app = makeApp({ cameraStatus })
    expect(JSON.parse((await get(app)).body)).toEqual({ cameras: null })

    cameraStatus.report('board-1', report)
    expect(JSON.parse((await get(app)).body)).toEqual({ cameras: { ...report, error: null, pending: false } })

    const res = await put(app)
    expect(res.statusCode).toBe(202)
    expect(send).toHaveBeenCalledWith('board-1', { kind: 'cameras.configure', data: settings })
    expect(JSON.parse(res.body).cameras.pending).toBe(true)

    cameraStatus.report('board-1', { ...report, fps: 15, error: 'camera "x" not found' })
    expect(JSON.parse((await get(app)).body).cameras).toMatchObject({ fps: 15, error: 'camera "x" not found', pending: false })

    online(false)
    expect(JSON.parse((await get(app)).body)).toEqual({ cameras: null })
  })

  it('sends nothing to a bridge that is offline or not on its own cameras', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue(row)
    online(false)
    expect((await put(makeApp({ cameraStatus: new CameraStatus() }))).statusCode).toBe(503)
    online(true)
    expect((await put(makeApp({ cameraStatus: new CameraStatus() }))).statusCode).toBe(409)
    expect(send).not.toHaveBeenCalled()
  })

  it('refuses settings outside the schema and strips unknown fields before they reach the bridge', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue(row)
    online(true)
    const cameraStatus = new CameraStatus()
    cameraStatus.report('board-1', report)
    for (const bad of [
      { ...settings, fps: 120 },
      { ...settings, size: '800x600' },
      { ...settings, cameras: ['/dev/v4l/by-path/a', '/dev/v4l/by-path/a'] },
      { fps: 30 },
    ])
      expect((await put(makeApp({ cameraStatus }), bad)).statusCode).toBe(400)
    expect(send).not.toHaveBeenCalled()
    // Unknown fields are stripped, as on every route, so the bridge's strict schema never sees them
    expect((await put(makeApp({ cameraStatus }), { ...settings, extra: 1 })).statusCode).toBe(202)
    expect(send).toHaveBeenCalledWith('board-1', { kind: 'cameras.configure', data: settings })
  })

  it('is absent without boards.vision.enabled', async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue(row)
    online(true)
    vi.mocked(flags.flagEnabled).mockResolvedValue(false)
    const cameraStatus = new CameraStatus()
    cameraStatus.report('board-1', report)
    expect((await get(makeApp({ cameraStatus }))).statusCode).toBe(404)
    expect((await put(makeApp({ cameraStatus }))).statusCode).toBe(404)
    expect(send).not.toHaveBeenCalled()
    vi.mocked(flags.flagEnabled).mockResolvedValue(true)
  })

  it("returns 403 for another user's board", async () => {
    vi.mocked(queries.getBoardById).mockResolvedValue({ ...row, owner_user_id: 'user-2' })
    expect((await get(makeApp())).statusCode).toBe(403)
  })
})
