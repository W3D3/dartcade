// Board sharing (boards.sharing.enabled): the owner lets friends play on a board, the friends see the
// boards shared with them. Using one is findUsableBoard's (boards/own.ts); managing it stays the owner's.
import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { requireAuth } from '../auth/middleware.js'
import { findOwnBoard } from '../boards/own.js'
import { bridgeConnections } from '../bridge-gw/connections.js'
import { areFriends } from '../db/friends.js'
import { shareBoard, sharesOfBoard, unshareBoard, usableShares } from '../db/boardShares.js'
import { ApiError, notFound } from './errors.js'
import { requireFlag } from './flagGate.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

type Opts = FastifyPluginOptions & {
  db: Kysely<Database>
  /** A share ended: the friend's lobby gives up the board (LobbyService.shareEnded). */
  shareEnded: (userId: string) => Promise<void>
}

export function boardSharesApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db, shareEnded } = opts

  /** The board, if the flag is on for the user and they own it; else throws 404 or 403. */
  async function ownBoard(id: string, userId: string) {
    await requireFlag(db, 'boards.sharing.enabled', userId)
    const own = await findOwnBoard(db, id, userId)
    if ('board' in own) return own.board
    throw own.problem === 'not_found' ? notFound() : new ApiError(403, { error: 'forbidden' })
  }

  app.get<Route<'listSharedBoards'>>(
    '/api/boards/shared',
    { preValidation: requireAuth, schema: fromSpec('listSharedBoards') },
    async req => {
      await requireFlag(db, 'boards.sharing.enabled', req.userId)
      const rows = await usableShares(db, req.userId)
      return {
        boards: rows.map(b => {
          const conn = bridgeConnections.get(b.id)
          return {
            id: b.id,
            name: b.name,
            online: bridgeConnections.isOnline(b.id),
            bmReachable: conn?.bmUp ?? null,
            detectionSource: conn?.detectionSource ?? null,
            ownerId: b.owner_user_id,
            ownerName: b.owner_name,
          }
        }),
      }
    },
  )

  app.get<Route<'listBoardShares'>>(
    '/api/boards/:id/shares',
    { preValidation: requireAuth, schema: fromSpec('listBoardShares') },
    async req => {
      const board = await ownBoard(req.params.id, req.userId)
      const shares = await sharesOfBoard(db, board.id)
      return { shares: shares.map(s => ({ userId: s.userId, name: s.name, sharedAt: s.sharedAt.toISOString() })) }
    },
  )

  app.put<Route<'shareBoard'>>(
    '/api/boards/:id/shares/:userId',
    { preValidation: requireAuth, schema: fromSpec('shareBoard') },
    async (req, reply) => {
      const board = await ownBoard(req.params.id, req.userId)
      if (!(await areFriends(db, req.userId, req.params.userId)))
        throw new ApiError(400, { error: 'you can only share a board with a friend' })
      await shareBoard(db, board.id, req.params.userId)
      return reply.code(204).send()
    },
  )

  // The owner revokes a friend; a friend leaves (themselves only)
  app.delete<Route<'unshareBoard'>>(
    '/api/boards/:id/shares/:userId',
    { preValidation: requireAuth, schema: fromSpec('unshareBoard') },
    async (req, reply) => {
      const { id, userId } = req.params
      const boardId = userId === req.userId ? id : (await ownBoard(id, req.userId)).id
      if (!(await unshareBoard(db, boardId, userId))) throw notFound()
      await shareEnded(userId)
      return reply.code(204).send()
    },
  )

  done()
}
