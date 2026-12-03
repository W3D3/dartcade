// Every game on the platform, for admins and moderators (schema/api-v1.yaml, tag admin).
import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { requireAdmin, requireModerator } from '../auth/admin.js'
import { requireAuth } from '../auth/middleware.js'
import {
  deleteGame,
  playerIdsOf,
  getInvalidation,
  invalidateGame,
  listAllGames,
  restoreGame,
  type AdminGame,
  type Invalidation,
} from '../db/adminGames.js'
import { getFinishedGame } from '../db/history.js'
import { decodeCursor, encodeCursor } from '../history/cursor.js'
import { storedDetail } from '../history/detail.js'
import { ApiError, notFound } from './errors.js'
import { toSummary } from './games.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

type Opts = FastifyPluginOptions & {
  db: Kysely<Database>
  /** These players' game history changed (a game invalidated, restored or deleted). */
  onPlayersChanged: (userIds: string[]) => void
}

function serializeInvalidation(i: Invalidation | null) {
  return i && { at: i.at.toISOString(), by: i.by, reason: i.reason }
}

function serialize(g: AdminGame) {
  return {
    id: g.id,
    mode: g.game_id,
    status: g.status,
    config: g.config,
    createdAt: g.created_at.toISOString(),
    finishedAt: g.finished_at?.toISOString() ?? null,
    board: g.board,
    ranked: g.ranked,
    voided: g.voided,
    invalidated: serializeInvalidation(g.invalidated),
    players: g.seats.map(s => ({
      seat: s.seat,
      name: s.name,
      userId: s.user_id,
      bot: s.bot_level === null ? null : { level: s.bot_level },
      placement: s.placement,
      forfeited: s.forfeited,
    })),
  }
}

/** Every route here is for admins and moderators, except the hard delete: admins only. */
export function adminGamesApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db, onPlayersChanged } = opts
  const moderatorOnly = [requireAuth, requireModerator]
  const adminOnly = [requireAuth, requireAdmin]

  app.get<Route<'listAdminGames'>>('/api/admin/games', { preValidation: moderatorOnly, schema: fromSpec('listAdminGames') }, async req => {
    const { status = 'finished', mode, player, board, ranked, from, to, limit = 25, cursor } = req.query
    const after = cursor === undefined ? null : decodeCursor(cursor)
    if (cursor !== undefined && after === null) throw new ApiError(400, { error: 'invalid cursor' })
    const page = await listAllGames(
      db,
      {
        status,
        mode,
        player,
        board,
        ranked,
        from: from === undefined ? undefined : new Date(from),
        to: to === undefined ? undefined : new Date(to),
      },
      { limit, after },
    )
    return { games: page.games.map(serialize), nextCursor: page.next ? encodeCursor(page.next) : null }
  })

  app.get<Route<'getAdminGame'>>('/api/admin/games/:id', { preValidation: moderatorOnly, schema: fromSpec('getAdminGame') }, async req => {
    const game = await getFinishedGame(db, req.params.id)
    if (!game) throw notFound()
    const built = await storedDetail(db, game, (message, fields = {}) => {
      req.log.warn(fields, message)
    })
    if (!built) throw notFound()
    return {
      game: toSummary(game, true),
      detail: built.detail,
      stats: built.stats,
      invalidated: serializeInvalidation(await getInvalidation(db, game.id)),
    }
  })

  app.post<Route<'invalidateAdminGame'>>(
    '/api/admin/games/:id/invalidate',
    { preValidation: moderatorOnly, schema: fromSpec('invalidateAdminGame') },
    async req => {
      const reason = req.body.reason?.trim() || null
      const players = await playerIdsOf(db, req.params.id)
      const result = await invalidateGame(db, req.params.id, req.userId, reason)
      if (result === 'not-found') throw notFound()
      if (result === 'not-finished') throw new ApiError(409, { error: 'Only a finished game can be invalidated' })
      if (result === 'already-invalidated') throw new ApiError(409, { error: 'This game is already invalidated' })
      onPlayersChanged(players)
      req.log.info({ sessionId: req.params.id, moderatorId: req.userId, recalculated: result.recalculated }, 'moderator invalidated game')
      return result
    },
  )

  app.post<Route<'restoreAdminGame'>>(
    '/api/admin/games/:id/restore',
    { preValidation: moderatorOnly, schema: fromSpec('restoreAdminGame') },
    async req => {
      const players = await playerIdsOf(db, req.params.id)
      const result = await restoreGame(db, req.params.id, req.userId)
      if (result === 'not-found') throw notFound()
      if (result === 'not-invalidated') throw new ApiError(409, { error: 'This game is not invalidated' })
      onPlayersChanged(players)
      req.log.info({ sessionId: req.params.id, moderatorId: req.userId, recalculated: result.recalculated }, 'moderator restored game')
      return result
    },
  )

  app.delete<Route<'deleteAdminGame'>>(
    '/api/admin/games/:id',
    { preValidation: adminOnly, schema: fromSpec('deleteAdminGame') },
    async req => {
      const players = await playerIdsOf(db, req.params.id)
      const result = await deleteGame(db, req.params.id, req.userId)
      if (result === 'not-found') throw notFound()
      if (result === 'active') throw new ApiError(409, { error: 'A game in progress cannot be deleted' })
      onPlayersChanged(players)
      req.log.info({ sessionId: req.params.id, adminId: req.userId, recalculated: result.recalculated }, 'admin deleted game')
      return result
    },
  )

  done()
}
