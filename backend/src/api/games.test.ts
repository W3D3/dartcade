import '../test/authAs.js'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createFastify } from './fastify.js'
import { gamesApiPlugin } from './games.js'
import type { HistoryGame } from '../db/history.js'
import { setOverrides, setupFlags } from '../flags/index.js'
import { courseSource, setCourseSource } from '../games/minigolfCourseSource.js'

vi.mock('../db/history.js', () => ({
  listFinishedGames: vi.fn(),
  getStatRows: vi.fn().mockResolvedValue([]),
  getViewableGame: vi.fn(),
  getBestStat: vi.fn(),
  getGameDetails: vi.fn().mockResolvedValue(new Map()),
  saveGameDetail: vi.fn(),
}))
vi.mock('../db/queries.js', () => ({ getSessionEvents: vi.fn().mockResolvedValue([]) }))
vi.mock('../auth/session.js', () => ({ getAuthUser: vi.fn().mockResolvedValue(null) }))
vi.mock('../db/users.js', () => ({ getRoleAndEmail: vi.fn() }))

import * as history from '../db/history.js'
import * as queries from '../db/queries.js'
import * as middleware from '../auth/middleware.js'
import { getAuthUser } from '../auth/session.js'
import { getRoleAndEmail } from '../db/users.js'

const game = (o: Partial<HistoryGame> = {}): HistoryGame => ({
  id: 'g1',
  game_id: 'x01',
  config: { startScore: 501, inMode: 'straight', outMode: 'double', firstTo: 3, bullOff: 'off', bullValue: '25_50', maxRounds: 50 },
  rng_seed: 0,
  game_version: 1,
  created_at: new Date('2026-10-01T09:00:00Z'),
  finished_at: new Date('2026-10-01T09:30:00Z'),
  board: { id: 'b1', name: 'Living room' },
  mySeat: 0,
  invalidated: false,
  seats: [
    {
      seat: 0,
      name: 'Christoph',
      user_id: 'user-1',
      avatar: { kind: 'upload', version: 2 },
      bot_level: null,
      placement: 1,
      throw_position: 1,
      stats: { average: 83.9, legsWon: 3 },
      forfeited: false,
    },
    {
      seat: 1,
      name: 'Guest',
      user_id: null,
      avatar: { kind: 'none' },
      bot_level: null,
      placement: 2,
      throw_position: 0,
      stats: { average: 71.6, legsWon: 1 },
      forfeited: false,
    },
  ],
  ...o,
})

function makeApp() {
  const app = createFastify()
  app.register(gamesApiPlugin, { db: {} as any })
  return app
}

beforeEach(() => vi.clearAllMocks())

describe('GET /api/gamemodes', () => {
  it('lists the game modes (signed out: only what is on for everyone)', async () => {
    await setupFlags(new Set())
    const res = await makeApp().inject({ method: 'GET', url: '/api/gamemodes' })
    expect(res.statusCode).toBe(200)
    expect(res.json().modes.map((m: any) => ({ id: m.id, teams: m.teams, supportsBots: m.supportsBots }))).toEqual([
      { id: 'atc', teams: false, supportsBots: true },
      { id: 'x01', teams: true, supportsBots: true },
      { id: 'p121', teams: false, supportsBots: true },
      { id: 'minigolf', teams: false, supportsBots: true },
      { id: 'hilo', teams: false, supportsBots: true },
      { id: 'cricket', teams: true, supportsBots: true },
    ])
  })

  it('lists a mode only for whom its flag is on (Minigolf set to admins)', async () => {
    await setupFlags(new Set())
    await setOverrides(new Map([['gamemode.minigolf.enabled', { mode: 'admins', userIds: [] }]]))
    vi.mocked(getAuthUser).mockResolvedValueOnce({ userId: 'admin-1', impersonatedBy: null })
    vi.mocked(getRoleAndEmail).mockResolvedValueOnce({ role: 'admin', email: 'boss@x' })
    const res = await makeApp().inject({ method: 'GET', url: '/api/gamemodes' })
    expect(res.json().modes.map((m: { id: string }) => m.id)).toEqual([
      'atc',
      'x01',
      'p121',
      'catch40',
      'minigolf',
      'dungeon',
      'hilo',
      'cricket',
      'shanghai',
      'bobs27',
      'soccer',
    ])
    await setOverrides(new Map())
  })

  it("lists Minigolf's published courses plus Mixed", async () => {
    const code = courseSource()
    setCourseSource({
      ...code,
      officialCourses: () =>
        Promise.resolve([
          { id: 'c1', name: 'Canal Street' },
          { id: 'c2', name: 'Mesa' },
        ]),
    })
    try {
      await setupFlags(new Set())
      vi.mocked(getAuthUser).mockResolvedValueOnce({ userId: 'admin-1', impersonatedBy: null })
      vi.mocked(getRoleAndEmail).mockResolvedValueOnce({ role: 'admin', email: 'boss@x' })
      const res = await makeApp().inject({ method: 'GET', url: '/api/gamemodes' })
      const minigolf = res.json().modes.find((m: { id: string }) => m.id === 'minigolf')
      expect(minigolf.configMeta.course.options).toEqual([
        { value: 'c1', label: 'Canal Street' },
        { value: 'c2', label: 'Mesa' },
        { value: 'mixed', label: 'Mixed course' },
      ])
      expect(minigolf.configMeta.tries.options).toHaveLength(2)
    } finally {
      setCourseSource(code)
    }
  })
})

describe('GET /api/games', () => {
  it('returns a page of summaries and the next cursor', async () => {
    vi.mocked(history.listFinishedGames).mockResolvedValue({
      games: [game()],
      next: { finishedAt: new Date('2026-10-01T09:30:00Z'), id: 'g1' },
    })
    const res = await makeApp().inject({ method: 'GET', url: '/api/games?mode=x01&limit=10' })
    expect(res.statusCode).toBe(200)
    expect(history.listFinishedGames).toHaveBeenCalledWith(expect.anything(), 'user-1', { mode: 'x01', limit: 10, after: null })
    const body = res.json()
    expect(body.games[0]).toMatchObject({
      id: 'g1',
      mode: 'x01',
      mySeat: 0,
      invalidated: false,
      board: { name: 'Living room' },
      finishedAt: '2026-10-01T09:30:00.000Z',
    })
    expect(body.games[0].players[1]).toEqual({
      seat: 1,
      name: 'Guest',
      userId: null,
      avatar: { kind: 'none' },
      bot: null,
      placement: 2,
      throwPosition: 0,
      stats: { average: 71.6, legsWon: 1 },
      forfeited: false,
    })
    expect(typeof body.nextCursor).toBe('string')
  })

  it('passes the cursor back in and defaults the limit', async () => {
    vi.mocked(history.listFinishedGames).mockResolvedValue({ games: [], next: null })
    const first = { games: [game()], next: { finishedAt: new Date('2026-10-01T09:30:00Z'), id: 'g1' } }
    vi.mocked(history.listFinishedGames).mockResolvedValueOnce(first)
    const app = makeApp()
    const cursor = (await app.inject({ method: 'GET', url: '/api/games' })).json().nextCursor
    const res = await app.inject({ method: 'GET', url: `/api/games?cursor=${cursor}` })
    expect(res.json()).toEqual({ games: [], nextCursor: null })
    expect(vi.mocked(history.listFinishedGames).mock.calls[1][2]).toEqual({ mode: undefined, limit: 25, after: first.next })
  })

  it('400 for a cursor it did not issue', async () => {
    const res = await makeApp().inject({ method: 'GET', url: '/api/games?cursor=bogus' })
    expect(res.statusCode).toBe(400)
  })
})

describe('GET /api/games/stats', () => {
  it('aggregates the last 30 days by default', async () => {
    const res = await makeApp().inject({ method: 'GET', url: '/api/games/stats' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ days: 30, matches: 0, wins: 0, contested: 0, modes: {} })
    const since = vi.mocked(history.getStatRows).mock.calls[0][2]
    expect(Date.now() - since.getTime()).toBeGreaterThanOrEqual(60 * 86_400_000 - 1000)
  })
})

describe('GET /api/games/best', () => {
  it('401 when signed out', async () => {
    vi.mocked(middleware.requireAuth).mockImplementationOnce((_req: any, reply: any) => {
      reply.code(401).send({ error: 'unauthorized' })
    })
    const res = await makeApp().inject({ method: 'GET', url: '/api/games/best?mode=p121&stat=highestMade' })
    expect(res.statusCode).toBe(401)
  })

  it('400 for a bad mode', async () => {
    const res = await makeApp().inject({ method: 'GET', url: '/api/games/best?mode=Not-Ok&stat=highestMade' })
    expect(res.statusCode).toBe(400)
  })

  it('returns the seeded best', async () => {
    vi.mocked(history.getBestStat).mockResolvedValue({ value: 131, finishedAt: new Date('2026-10-02T00:00:00Z'), gameId: 'g-1' })
    const res = await makeApp().inject({ method: 'GET', url: '/api/games/best?mode=p121&stat=highestMade' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ best: { value: 131, finishedAt: '2026-10-02T00:00:00.000Z', gameId: 'g-1' } })
    expect(history.getBestStat).toHaveBeenCalledWith(expect.anything(), 'user-1', 'p121', 'highestMade')
  })

  it('null when there is none', async () => {
    vi.mocked(history.getBestStat).mockResolvedValue(null)
    const res = await makeApp().inject({ method: 'GET', url: '/api/games/best?mode=p121&stat=highestMade' })
    expect(res.json()).toEqual({ best: null })
  })
})

describe('GET /api/games/:id', () => {
  it('404 when the game is not viewable', async () => {
    vi.mocked(history.getViewableGame).mockResolvedValue(undefined)
    expect((await makeApp().inject({ method: 'GET', url: '/api/games/g1' })).statusCode).toBe(404)
  })

  it('returns the game and its detail', async () => {
    vi.mocked(history.getViewableGame).mockResolvedValue(game())
    const res = await makeApp().inject({ method: 'GET', url: '/api/games/g1' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({
      game: { id: 'g1', mySeat: 0 },
      detail: { mode: 'x01', legs: [] },
      stats: { seats: [{ index: 0 }, { index: 1 }] },
    })
    expect(queries.getSessionEvents).toHaveBeenCalledWith(expect.anything(), 'g1')
  })

  it('hides account ids from someone without a seat', async () => {
    vi.mocked(history.getViewableGame).mockResolvedValue(game({ mySeat: null }))
    const body = (await makeApp().inject({ method: 'GET', url: '/api/games/g1' })).json()
    expect(body.game.mySeat).toBeNull()
    expect(body.game.players.map((p: any) => p.userId)).toEqual([null, null])
    expect(body.game.players[0].avatar).toEqual({ kind: 'none' })
  })

  it("returns a seated viewer each player's account and picture", async () => {
    vi.mocked(history.getViewableGame).mockResolvedValue(game())
    const body = (await makeApp().inject({ method: 'GET', url: '/api/games/g1' })).json()
    expect(body.game.players[0]).toMatchObject({ userId: 'user-1', avatar: { kind: 'upload', version: 2 } })
  })

  it("returns a bot seat's level, null for everyone else", async () => {
    const g = game()
    g.seats[1] = { ...g.seats[1], name: 'Bot Lvl 7', bot_level: 7 }
    vi.mocked(history.getViewableGame).mockResolvedValue(g)
    const body = (await makeApp().inject({ method: 'GET', url: '/api/games/g1' })).json()
    expect(body.game.players.map((p: any) => p.bot)).toEqual([null, { level: 7 }])
  })
})
