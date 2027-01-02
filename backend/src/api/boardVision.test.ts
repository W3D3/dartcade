import '../test/authAs.js'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createFastify } from './fastify.js'
import { boardVisionApiPlugin } from './boardVision.js'

const { vision, switchSource, get } = vi.hoisted(() => ({ vision: vi.fn(), switchSource: vi.fn(), get: vi.fn() }))
vi.mock('../bridge-gw/connections.js', () => ({ bridgeConnections: { get, vision, switchSource } }))
vi.mock('../db/queries.js', () => ({ getBoardById: vi.fn() }))
vi.mock('../flags/index.js', () => ({ flagEnabled: vi.fn(), loadFlagUser: vi.fn().mockResolvedValue(null) }))

import * as queries from '../db/queries.js'
import * as flags from '../flags/index.js'
import { BRIDGE_DISCONNECTED } from '../shared/boardErrors.js'

const app = () => {
  const a = createFastify()
  a.register(boardVisionApiPlugin, { db: {} as any })
  return a
}

const bridgeState = {
  calibrating: true,
  cameras: [
    {
      input: '/dev/v4l/by-path/a',
      width: 1280,
      height: 720,
      calibrated: true,
      error_px: 0.8,
      error_mm: 0.3,
      edges: 412,
      wires: [[{ x: 1, y: 2 }]],
    },
    { input: '/dev/v4l/by-path/b', width: 1280, height: 720, calibrated: false },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(flags.flagEnabled).mockResolvedValue(true)
  vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'b1', owner_user_id: 'user-1' } as any)
  get.mockReturnValue({ helloReceived: true, bridgeLevel: 3 })
})

describe('board source and calibration', () => {
  it('is absent without the flag, and for the owner only', async () => {
    vi.mocked(flags.flagEnabled).mockResolvedValue(false)
    expect((await app().inject({ method: 'GET', url: '/api/boards/b1/vision' })).statusCode).toBe(404)
    vi.mocked(flags.flagEnabled).mockResolvedValue(true)
    vi.mocked(queries.getBoardById).mockResolvedValue({ id: 'b1', owner_user_id: 'other' } as any)
    expect((await app().inject({ method: 'POST', url: '/api/boards/b1/vision/fit' })).statusCode).toBe(403)
    expect(vision).not.toHaveBeenCalled()
  })

  it('asks no bridge that is offline or too old to understand', async () => {
    get.mockReturnValue(undefined)
    expect((await app().inject({ method: 'GET', url: '/api/boards/b1/vision' })).statusCode).toBe(503)
    get.mockReturnValue({ helloReceived: true, bridgeLevel: 2 })
    const res = await app().inject({ method: 'PUT', url: '/api/boards/b1/source', payload: { source: 'cameras' } })
    expect(res.statusCode).toBe(409)
    expect(res.json().error).toMatch(/update the board's bridge/)
    expect(vision).not.toHaveBeenCalled()
    expect(switchSource).not.toHaveBeenCalled()
  })

  it('switches the source, or says why the bridge refused', async () => {
    switchSource.mockResolvedValue({ id: 'x' })
    const ok = await app().inject({ method: 'PUT', url: '/api/boards/b1/source', payload: { source: 'cameras' } })
    expect(ok.statusCode).toBe(204)
    // A managed switch stops Board Manager (about 10 s) and waits up to 45 s for it to answer on the way back
    expect(switchSource.mock.calls[0][2]).toBeGreaterThanOrEqual(60_000)
    switchSource.mockResolvedValue({ id: 'x', error: 'no cameras found' })
    const refused = await app().inject({ method: 'PUT', url: '/api/boards/b1/source', payload: { source: 'cameras' } })
    expect(refused.statusCode).toBe(409)
    expect(refused.json()).toEqual({ error: 'no cameras found' })
    switchSource.mockResolvedValue('timeout')
    expect((await app().inject({ method: 'PUT', url: '/api/boards/b1/source', payload: { source: 'cameras' } })).statusCode).toBe(503)
    switchSource.mockResolvedValue('disconnected')
    const cut = await app().inject({ method: 'PUT', url: '/api/boards/b1/source', payload: { source: 'cameras' } })
    expect(cut.statusCode).toBe(503)
    expect(cut.json()).toEqual({ error: BRIDGE_DISCONNECTED })
    expect((await app().inject({ method: 'PUT', url: '/api/boards/b1/source', payload: { source: 'usb' } })).statusCode).toBe(400)
  })

  it('answers with the cameras in the API shape', async () => {
    vision.mockResolvedValue({ id: 'x', status: 200, state: bridgeState })
    const res = await app().inject({ method: 'GET', url: '/api/boards/b1/vision' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      calibrating: true,
      rings: null,
      cameras: [
        {
          input: '/dev/v4l/by-path/a',
          width: 1280,
          height: 720,
          calibrated: true,
          errorPx: 0.8,
          errorMm: 0.3,
          edges: 412,
          wires: [[{ x: 1, y: 2 }]],
        },
        { input: '/dev/v4l/by-path/b', width: 1280, height: 720, calibrated: false, errorPx: null, errorMm: null, edges: null, wires: [] },
      ],
    })
    expect(vision).toHaveBeenCalledWith('b1', { op: 'state' }, expect.any(Number))
  })

  it("sends the click on the 20 and passes the bridge's refusal on", async () => {
    vision.mockResolvedValue({ id: 'x', status: 200, state: bridgeState })
    const url = '/api/boards/b1/vision/cameras/1/calibrate'
    expect((await app().inject({ method: 'POST', url, payload: { twenty: { x: 640, y: 120 } } })).statusCode).toBe(200)
    expect(vision).toHaveBeenCalledWith('b1', { op: 'calibrate', cam: 1, twenty: { x: 640, y: 120 } }, expect.any(Number))
    vision.mockResolvedValue({ id: 'x', status: 422, error: 'no board found near the click' })
    const refused = await app().inject({ method: 'POST', url, payload: { twenty: { x: 640, y: 120 } } })
    expect(refused.statusCode).toBe(422)
    expect(refused.json()).toEqual({ error: 'no board found near the click' })
    vision.mockResolvedValue({ id: 'x', status: 500, error: 'disk full' })
    expect((await app().inject({ method: 'POST', url: '/api/boards/b1/vision/fit' })).statusCode).toBe(502)
    expect((await app().inject({ method: 'POST', url, payload: {} })).statusCode).toBe(400)
  })

  it("serves a camera's frame and ends the calibration", async () => {
    vision.mockResolvedValue({ id: 'x', status: 200, image: Buffer.from([0xff, 0xd8]).toString('base64') })
    const frame = await app().inject({ method: 'GET', url: '/api/boards/b1/vision/cameras/2/frame?t=1' })
    expect(frame.statusCode).toBe(200)
    expect(frame.headers['content-type']).toBe('image/jpeg')
    expect(frame.headers['cache-control']).toBe('no-store')
    expect(frame.rawPayload).toEqual(Buffer.from([0xff, 0xd8]))
    expect(vision).toHaveBeenCalledWith('b1', { op: 'frame', cam: 2 }, expect.any(Number))
    vision.mockResolvedValue({ id: 'x', status: 200, state: bridgeState })
    expect((await app().inject({ method: 'POST', url: '/api/boards/b1/vision/done' })).statusCode).toBe(204)
    expect(vision).toHaveBeenLastCalledWith('b1', { op: 'done' }, expect.any(Number))
  })
})
