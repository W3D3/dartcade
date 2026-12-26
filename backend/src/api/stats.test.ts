import '../test/authAs.js'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createFastify } from './fastify.js'
import { statsApiPlugin } from './stats.js'
import type { StatGameRow } from '../stats/x01Legs.js'
import type { X01Detail } from '../session/types.js'

vi.mock('../flags/index.js', () => ({ flagEnabled: vi.fn(), loadFlagUser: vi.fn(), modeAvailable: vi.fn() }))
vi.mock('../db/history.js', () => ({
  x01StatOptions: vi.fn(),
  listX01StatGames: vi.fn(),
  countX01StatLegs: vi.fn(),
  listStatGames: vi.fn(),
  countStatGames: vi.fn(),
}))
vi.mock('../history/detail.js', () => ({ storedDetails: vi.fn() }))

import { flagEnabled, loadFlagUser, modeAvailable } from '../flags/index.js'
import { countStatGames, countX01StatLegs, listStatGames, listX01StatGames, x01StatOptions } from '../db/history.js'
import type { AtcDetail, Bobs27Detail, CricketDetail } from '../session/types.js'
import { storedDetails } from '../history/detail.js'

const DAY_MS = 86_400_000

const game: StatGameRow = {
  id: 'g1',
  game_id: 'x01',
  config: { startScore: 501, outMode: 'double' },
  rng_seed: 0,
  game_version: 1,
  created_at: new Date('2026-11-01T20:00:00Z'),
  finished_at: new Date('2026-11-01T20:30:00Z'),
  board: null,
  mySeat: 0,
  invalidated: false,
  kind: 'solo',
  seats: [
    {
      seat: 0,
      name: 'Christoph',
      user_id: 'user-1',
      avatar: { kind: 'none' },
      bot_level: null,
      placement: 1,
      throw_position: 0,
      stats: {},
      forfeited: false,
    },
  ],
}
const dart = (name: string, number: number, multiplier: 1 | 2 | 3) => ({
  index: 0,
  segment: { name, number, multiplier, bed: multiplier === 2 ? ('Double' as const) : ('Single' as const) },
  coords: null,
  source: 'manual' as const,
  corrected: false,
  thrownAt: '',
})
// One leg of 501: nine darts, the last on D12
const detail: X01Detail = {
  mode: 'x01',
  legs: [
    {
      leg: 0,
      starter: 0,
      winner: 0,
      visits: [
        {
          visit: 0,
          seat: 0,
          committedAt: '',
          darts: [dart('T20', 20, 3), dart('T20', 20, 3), dart('T20', 20, 3)],
          scored: 180,
          remaining: 321,
          bust: false,
        },
        {
          visit: 1,
          seat: 0,
          committedAt: '',
          darts: [dart('T20', 20, 3), dart('T20', 20, 3), dart('T20', 20, 3)],
          scored: 180,
          remaining: 141,
          bust: false,
        },
        {
          visit: 2,
          seat: 0,
          committedAt: '',
          darts: [dart('T20', 20, 3), dart('T19', 19, 3), dart('D12', 12, 2)],
          scored: 141,
          remaining: 0,
          bust: false,
        },
      ],
    },
  ],
}

function makeApp() {
  const app = createFastify()
  app.register(statsApiPlugin, { db: {} as any })
  return app
}
const get = (url: string) => makeApp().inject({ method: 'GET', url })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(flagEnabled).mockResolvedValue(true)
  vi.mocked(loadFlagUser).mockResolvedValue(null)
  vi.mocked(modeAvailable).mockResolvedValue(true)
  vi.mocked(x01StatOptions).mockResolvedValue({ starts: [501, 301], outs: ['straight', 'double'] })
  vi.mocked(listX01StatGames).mockResolvedValue([game])
  vi.mocked(countX01StatLegs).mockResolvedValue(7)
  vi.mocked(storedDetails).mockResolvedValue([{ detail, stats: { rows: [], seats: [] } }])
})

describe('GET /api/stats/x01', () => {
  it('is not there while stats.enabled is off for the user', async () => {
    vi.mocked(flagEnabled).mockResolvedValue(false)
    const res = await get('/api/stats/x01')
    expect(res.statusCode).toBe(404)
    expect(flagEnabled).toHaveBeenCalledWith('stats.enabled', null)
    expect(listX01StatGames).not.toHaveBeenCalled()
  })

  it('picks the start score and out rule played most when they are left out', async () => {
    const res = await get('/api/stats/x01')
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({
      applied: { range: 'legs50', start: 501, out: 'straight', kind: 'all' },
      options: { starts: [301, 501], outModes: ['straight', 'double'] },
      totalLegs: 7,
    })
    // Last 50 legs: at most 100 games
    expect(listX01StatGames).toHaveBeenCalledWith({}, 'user-1', { start: 501, out: 'straight', kind: 'all' }, { limit: 100 })
    expect(countX01StatLegs).toHaveBeenCalledWith({}, 'user-1', { start: 501, out: 'straight', kind: 'all' })
  })

  it('passes the range and filters asked for through to the query', async () => {
    const before = Date.now()
    const res = await get('/api/stats/x01?range=days30&start=301&out=double&kind=bots')
    expect(res.json().applied).toEqual({ range: 'days30', start: 301, out: 'double', kind: 'bots' })
    const [, , filter, window] = vi.mocked(listX01StatGames).mock.calls[0]
    expect(filter).toEqual({ start: 301, out: 'double', kind: 'bots' })
    // Twice the 30 days: the range and the one before it
    expect(window.since?.getTime()).toBeGreaterThanOrEqual(before - 60 * DAY_MS)
    expect(window.since?.getTime()).toBeLessThanOrEqual(Date.now() - 60 * DAY_MS)
  })

  it('reads the legs from the games’ stored details', async () => {
    const res = await get('/api/stats/x01?range=all')
    expect(storedDetails).toHaveBeenCalledWith({}, [game], expect.any(Function))
    const body = res.json()
    expect(body.window.legs).toBe(1)
    expect(body.before).toBeNull()
    expect(body.overview.bests.bestLeg).toMatchObject({ value: 9, ref: { gameId: 'g1', kind: 'solo' } })
    expect(body.scoring.count180.value).toBe(2)
  })

  it('answers with no start or out rule, and reads nothing, for a user without X01 games', async () => {
    vi.mocked(x01StatOptions).mockResolvedValue({ starts: [], outs: [] })
    const res = await get('/api/stats/x01')
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({
      applied: { range: 'legs50', start: null, out: null, kind: 'all' },
      options: { starts: [], outModes: [] },
      totalLegs: 0,
      window: { legs: 0, from: null, to: null },
    })
    expect(listX01StatGames).not.toHaveBeenCalled()
    expect(countX01StatLegs).not.toHaveBeenCalled()
  })

  it('leaves out an out rule it does not know', async () => {
    vi.mocked(x01StatOptions).mockResolvedValue({ starts: [501], outs: ['bogus', 'double'] })
    const res = await get('/api/stats/x01')
    expect(res.json()).toMatchObject({ applied: { out: 'double' }, options: { outModes: ['double'] } })
  })

  it('rejects a range it does not know', async () => {
    expect((await get('/api/stats/x01?range=forever')).statusCode).toBe(400)
  })
})

describe('GET /api/stats/modes', () => {
  it('lists every mode with a page, a mode without games at zero', async () => {
    vi.mocked(countStatGames).mockResolvedValue(new Map([['cricket', 4]]))
    const res = await get('/api/stats/modes?range=all')
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      range: 'all',
      modes: [
        { mode: 'x01', games: 0 },
        { mode: 'atc', games: 0 },
        { mode: 'cricket', games: 4 },
        { mode: 'hilo', games: 0 },
        { mode: 'killer', games: 0 },
        { mode: 'p121', games: 0 },
        { mode: 'bobs27', games: 0 },
      ],
    })
    expect(countStatGames).toHaveBeenCalledWith({}, 'user-1', ['x01', 'atc', 'cricket', 'hilo', 'killer', 'p121', 'bobs27'], undefined)
  })

  it('counts the last 30 days when no period is asked for', async () => {
    vi.mocked(countStatGames).mockResolvedValue(new Map())
    const before = Date.now()
    await get('/api/stats/modes')
    const since = vi.mocked(countStatGames).mock.calls[0][3]
    expect(since?.getTime()).toBeGreaterThanOrEqual(before - 30 * DAY_MS)
    expect(since?.getTime()).toBeLessThanOrEqual(Date.now() - 30 * DAY_MS)
  })

  it('is not there while stats.enabled is off for the user', async () => {
    vi.mocked(flagEnabled).mockResolvedValue(false)
    expect((await get('/api/stats/modes')).statusCode).toBe(404)
    expect(countStatGames).not.toHaveBeenCalled()
  })
})

describe('GET /api/stats/cricket', () => {
  const cricketGame = { ...game, id: 'c1', game_id: 'cricket', config: { mode: 'standard' } }
  const cricket: CricketDetail = {
    mode: 'cricket',
    targets: [20, 19, 18, 17, 16, 15, 25],
    legs: [
      {
        leg: 0,
        starter: 0,
        winner: 0,
        marks: [],
        points: [0],
        visits: [
          { visit: 0, seat: 0, committedAt: '', darts: [dart('T20', 20, 3), dart('T19', 19, 3), dart('S18', 18, 1)], marks: 7, points: 0 },
        ],
      },
    ],
  }

  it('reads the period’s Cricket games from their stored details', async () => {
    vi.mocked(listStatGames).mockResolvedValue([cricketGame])
    vi.mocked(storedDetails).mockResolvedValue([{ detail: cricket, stats: { rows: [], seats: [] } }])
    const res = await get('/api/stats/cricket?range=days90')
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ range: 'days90', games: 1, mpr: 7, fivePlus: 1, legs: [{ mpr: 7, gameId: 'c1' }] })
    const [, user, mode, since] = vi.mocked(listStatGames).mock.calls[0]
    expect([user, mode]).toEqual(['user-1', 'cricket'])
    expect(since?.getTime()).toBeLessThanOrEqual(Date.now() - 90 * DAY_MS)
  })

  it('answers with nothing counted for a user without Cricket games', async () => {
    vi.mocked(listStatGames).mockResolvedValue([])
    vi.mocked(storedDetails).mockResolvedValue([])
    const res = await get('/api/stats/cricket')
    expect(res.json()).toMatchObject({ range: 'days30', games: 0, mpr: null, bestLeg: null, legs: [], insights: [] })
  })

  it('rejects a range of legs, which only X01 takes', async () => {
    expect((await get('/api/stats/cricket?range=legs50')).statusCode).toBe(400)
  })
})

describe('GET /api/stats/atc', () => {
  it('reads the period’s Around the Clock games from their stored details', async () => {
    const atcGame = { ...game, id: 'a1', game_id: 'atc', config: {} }
    const atc: AtcDetail = {
      mode: 'atc',
      sequence: [1, 2],
      visits: [
        { visit: 0, seat: 0, committedAt: '', darts: [dart('S1', 1, 1), dart('S2', 2, 1)], hits: 2, targetBefore: 1, targetAfter: 3 },
      ],
      progress: [
        {
          seat: 0,
          steps: [
            { target: 1, darts: 1, hit: true },
            { target: 2, darts: 1, hit: true },
          ],
        },
      ],
    }
    vi.mocked(listStatGames).mockResolvedValue([atcGame])
    vi.mocked(storedDetails).mockResolvedValue([{ detail: atc, stats: { rows: [], seats: [] } }])
    const res = await get('/api/stats/atc?range=all')
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ range: 'all', games: 1, finished: 1, bestFinish: { darts: 2, gameId: 'a1' } })
    expect(vi.mocked(listStatGames).mock.calls[0].slice(1)).toEqual(['user-1', 'atc', undefined])
  })
})

describe('GET /api/stats/bobs27', () => {
  it('reads the period’s Bob’s 27 games from their stored details', async () => {
    const bobsGame = { ...game, id: 'b1', game_id: 'bobs27', config: {} }
    const bobs: Bobs27Detail = {
      mode: 'bobs27',
      targets: [1, 2],
      visits: [
        { seat: 0, round: 1, target: 1, darts: 3, hits: 1, delta: 2, score: 29 },
        { seat: 0, round: 2, target: 2, darts: 3, hits: 0, delta: -4, score: 25 },
      ],
      seats: [{ place: 1, total: 25, out: null }],
    }
    vi.mocked(listStatGames).mockResolvedValue([bobsGame])
    vi.mocked(storedDetails).mockResolvedValue([{ detail: bobs, stats: { rows: [], seats: [] } }])
    const res = await get('/api/stats/bobs27?range=all')
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ range: 'all', games: 1, average: 25, hits: 1, darts: 6, best: { score: 25, gameId: 'b1' } })
    expect(vi.mocked(listStatGames).mock.calls[0].slice(1)).toEqual(['user-1', 'bobs27', undefined])
  })
})

describe('a game mode that is off for the user', () => {
  beforeEach(() => {
    vi.mocked(modeAvailable).mockImplementation(mode => Promise.resolve(mode !== 'killer'))
  })

  it('has no tab', async () => {
    vi.mocked(countStatGames).mockResolvedValue(new Map())
    const res = await get('/api/stats/modes')
    expect(res.json().modes.map((m: { mode: string }) => m.mode)).toEqual(['x01', 'atc', 'cricket', 'hilo', 'p121', 'bobs27'])
    expect(countStatGames).toHaveBeenCalledWith({}, 'user-1', ['x01', 'atc', 'cricket', 'hilo', 'p121', 'bobs27'], expect.any(Date))
  })

  it('has no stats page', async () => {
    expect((await get('/api/stats/killer')).statusCode).toBe(404)
    expect(listStatGames).not.toHaveBeenCalled()
  })
})
