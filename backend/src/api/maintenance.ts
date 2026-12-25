// The maintenance notice: public read for every page (signed in or not), admin writes. A save or
// clear is pushed to every open /ws/me at once; the SPA polls the public route as a fallback.
import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { requireAdmin } from '../auth/admin.js'
import { requireAuth } from '../auth/middleware.js'
import { getUsersByIds } from '../db/queries.js'
import { clearNotice, getNotice, saveNotice, type StoredNotice } from '../db/maintenance.js'
import type { MaintenanceNotice } from '../schema/lobby-ws.js'
import { cleanNoticeMessage, noticeProblem, noticeShown } from '../shared/maintenance.js'
import { ApiError } from './errors.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

type Opts = FastifyPluginOptions & { db: Kysely<Database>; push: (notice: MaintenanceNotice | null) => void }

function wire(n: StoredNotice): MaintenanceNotice {
  return {
    message: n.message,
    tone: n.tone,
    ...(n.startsAt && { startsAt: n.startsAt.toISOString() }),
    ...(n.endsAt && { endsAt: n.endsAt.toISOString() }),
    updatedAt: n.updatedAt.toISOString(),
  }
}

async function shown(db: Kysely<Database>): Promise<MaintenanceNotice | null> {
  const n = await getNotice(db)
  return n && noticeShown(n, new Date()) ? wire(n) : null
}

async function adminView(db: Kysely<Database>): Promise<{ notice?: MaintenanceNotice; updatedBy?: { id: string; name: string } }> {
  const n = await getNotice(db)
  if (!n) return {}
  const by = n.updatedBy ? (await getUsersByIds(db, [n.updatedBy])).at(0) : undefined
  return { notice: wire(n), ...(by && { updatedBy: { id: by.id, name: by.name } }) }
}

export function maintenanceApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db, push } = opts
  const adminOnly = [requireAuth, requireAdmin]

  app.get<Route<'getMaintenance'>>('/api/maintenance', { schema: fromSpec('getMaintenance') }, async (_req, reply) => {
    // Short: a save is pushed to signed-in tabs, the others poll once a minute
    reply.header('cache-control', 'public, max-age=15')
    const notice = await shown(db)
    return notice ? { notice } : {}
  })

  app.get<Route<'getAdminMaintenance'>>(
    '/api/admin/maintenance',
    { preValidation: adminOnly, schema: fromSpec('getAdminMaintenance') },
    () => adminView(db),
  )

  app.put<Route<'setMaintenance'>>(
    '/api/admin/maintenance',
    { preValidation: adminOnly, schema: fromSpec('setMaintenance') },
    async req => {
      const problem = noticeProblem(req.body, new Date())
      if (problem) throw new ApiError(400, { error: problem })
      const { tone, startsAt, endsAt } = req.body
      await saveNotice(
        db,
        {
          message: cleanNoticeMessage(req.body.message),
          tone,
          startsAt: startsAt ? new Date(startsAt) : null,
          endsAt: endsAt ? new Date(endsAt) : null,
        },
        req.userId,
      )
      const view = await adminView(db)
      // Just saved, so not past its end (noticeProblem refused that)
      push(view.notice ?? null)
      return view
    },
  )

  app.delete<Route<'clearMaintenance'>>(
    '/api/admin/maintenance',
    { preValidation: adminOnly, schema: fromSpec('clearMaintenance') },
    async (req, reply) => {
      await clearNotice(db, req.userId)
      push(null)
      return reply.code(204).send()
    },
  )

  done()
}
