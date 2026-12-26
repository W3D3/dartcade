import type { Warn } from '../log.js'
import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import type { components } from '../schema/api.js'
import { gameList } from '../games/index.js'
import type { AnyGameModule } from '../session/types.js'
import { requireAuth } from '../auth/middleware.js'
import { listFinishedGames, getStatRows, getViewableGame, getBestStat, type HistoryGame } from '../db/history.js'
import { decodeCursor, encodeCursor } from '../history/cursor.js'
import { aggregateStats } from '../history/stats.js'
import { storedDetail } from '../history/detail.js'
import { fromSpec } from './spec.js'
import { getAuthUser } from '../auth/session.js'
import { loadFlagUser, modeAvailable } from '../flags/index.js'
import type { Route } from './route.js'
import { DAY_MS } from '../shared/time.js'

type Opts = FastifyPluginOptions & { db: Kysely<Database> }
type GameSummary = components['schemas']['GameSummary']

/** The mode's configMeta, with each field's options read now where the mode has live ones (Minigolf's courses). */
async function liveConfigMeta(m: AnyGameModule): Promise<NonNullable<AnyGameModule['configMeta']>> {
  const meta = m.configMeta ?? {}
  const live = await Promise.all(Object.keys(meta).map(async key => [key, await m.liveOptions?.(key)] as const))
  return Object.fromEntries(live.map(([key, options]) => [key, options ? { ...meta[key], options } : meta[key]]))
}

/** The API shape of a game; account ids only for someone who holds a seat (or with `allIds`, for admins). */
export function toSummary(g: HistoryGame, allIds = false): GameSummary {
  return {
    id: g.id,
    mode: g.game_id,
    config: g.config,
    createdAt: g.created_at.toISOString(),
    finishedAt: g.finished_at.toISOString(),
    board: g.board,
    mySeat: g.mySeat,
    invalidated: g.invalidated,
    players: g.seats.map(s => {
      const userId = allIds || g.mySeat !== null ? s.user_id : null
      return {
        seat: s.seat,
        name: s.name,
        userId,
        // A hidden account hides its picture too: an upload's URL carries the id
        avatar: userId === null ? { kind: 'none' } : s.avatar,
        bot: s.bot_level === null ? null : { level: s.bot_level },
        placement: s.placement,
        throwPosition: s.throw_position,
        stats: s.stats,
        forfeited: s.forfeited,
      }
    }),
  }
}

/** GET /api/games/{id}'s body for a game; null when its detail can't be built. */
export async function gameDetailBody(
  db: Kysely<Database>,
  game: HistoryGame,
  warn: Warn,
): Promise<components['schemas']['GameDetail'] | null> {
  const built = await storedDetail(db, game, warn)
  return built && { game: toSummary(game), detail: built.detail, stats: built.stats }
}

export function gamesApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db } = opts

  // A mode behind a feature flag is listed only for whom it's on (signed out: off)
  app.get<Route<'listGameModes'>>('/api/gamemodes', { schema: fromSpec('listGameModes') }, async req => {
    const user = await loadFlagUser(db, (await getAuthUser(req))?.userId ?? null)
    const on = await Promise.all(gameList.map(m => modeAvailable(m.id, user)))
    return {
      modes: await Promise.all(
        gameList
          .filter((_, i) => on[i])
          .map(async m => ({
            id: m.id,
            defaultConfig: m.defaultConfig,
            configMeta: await liveConfigMeta(m),
            teams: m.teams === true,
            supportsBots: m.botTarget !== undefined,
          })),
      ),
    }
  })

  app.get<Route<'listGames'>>('/api/games', { preValidation: requireAuth, schema: fromSpec('listGames') }, async (req, reply) => {
    const { mode, limit = 25, cursor } = req.query
    const after = cursor === undefined ? null : decodeCursor(cursor)
    if (cursor !== undefined && after === null) return reply.code(400).send({ error: 'invalid cursor' })
    const page = await listFinishedGames(db, req.userId, { mode, limit, after })
    return reply.send({ games: page.games.map(g => toSummary(g)), nextCursor: page.next ? encodeCursor(page.next) : null })
  })

  app.get<Route<'getGameStats'>>('/api/games/stats', { preValidation: requireAuth, schema: fromSpec('getGameStats') }, async req => {
    const days = req.query.days ?? 30
    const now = new Date()
    // Twice the period: the earlier half is the comparison (previousAvg)
    const rows = await getStatRows(db, req.userId, new Date(now.getTime() - 2 * days * DAY_MS))
    return aggregateStats(rows, days, now)
  })

  app.get<Route<'getBestStat'>>('/api/games/best', { preValidation: requireAuth, schema: fromSpec('getBestStat') }, async req => {
    const best = await getBestStat(db, req.userId, req.query.mode, req.query.stat)
    return { best: best && { value: best.value, finishedAt: best.finishedAt.toISOString(), gameId: best.gameId } }
  })

  app.get<Route<'getGame'>>('/api/games/:id', { preValidation: requireAuth, schema: fromSpec('getGame') }, async (req, reply) => {
    const game = await getViewableGame(db, req.params.id, req.userId)
    if (!game) return reply.code(404).send({ error: 'not found' })
    const body = await gameDetailBody(db, game, (message, fields = {}) => {
      req.log.warn(fields, message)
    })
    if (!body) return reply.code(404).send({ error: 'not found' })
    return reply.send(body)
  })

  done()
}
