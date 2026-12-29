// Seasons for admins (`#/admin/seasons`): list them, schedule one, change one, start the next now,
// delete a scheduled one. Rules shared/seasons.ts, writes and their audit rows db/seasons.ts.
import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { requireAdmin } from '../auth/admin.js'
import { requireAuth } from '../auth/middleware.js'
import { createSeason, deleteSeason, listSeasons, startSeason, updateSeason, type StoredSeason } from '../db/seasons.js'
import { TRACKS } from '../shared/progression.js'
import type { SeasonDraft } from '../shared/seasons.js'
import { ApiError, notFound } from './errors.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

type Opts = FastifyPluginOptions & { db: Kysely<Database> }

const wire = (s: StoredSeason) => ({ ...s, startsAt: s.startsAt.toISOString(), endsAt: s.endsAt.toISOString() })
const draftOf = (b: { name: string; track: string; startsAt: string; endsAt: string }): SeasonDraft => ({
  name: b.name,
  track: b.track,
  startsAt: new Date(b.startsAt),
  endsAt: new Date(b.endsAt),
})

function settled(r: Awaited<ReturnType<typeof createSeason>>) {
  if (r === 'not-found') throw notFound()
  if ('problem' in r) throw new ApiError(409, { error: r.problem })
  return wire(r.ok)
}

export function adminSeasonsApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db } = opts
  const adminOnly = [requireAuth, requireAdmin]

  app.get<Route<'listAdminSeasons'>>(
    '/api/admin/seasons',
    { preValidation: adminOnly, schema: fromSpec('listAdminSeasons') },
    async () => ({
      seasons: (await listSeasons(db, new Date())).map(s => ({ ...wire(s), status: s.status, players: s.players })),
      tracks: [...TRACKS],
    }),
  )

  app.post<Route<'createSeason'>>('/api/admin/seasons', { preValidation: adminOnly, schema: fromSpec('createSeason') }, async req =>
    settled(await createSeason(db, req.userId, draftOf(req.body), new Date())),
  )

  app.patch<Route<'updateSeason'>>('/api/admin/seasons/:id', { preValidation: adminOnly, schema: fromSpec('updateSeason') }, async req =>
    settled(await updateSeason(db, req.userId, req.params.id, draftOf(req.body), new Date())),
  )

  app.post<Route<'startSeason'>>('/api/admin/seasons/:id/start', { preValidation: adminOnly, schema: fromSpec('startSeason') }, async req =>
    settled(await startSeason(db, req.userId, req.params.id, new Date())),
  )

  app.delete<Route<'deleteSeason'>>(
    '/api/admin/seasons/:id',
    { preValidation: adminOnly, schema: fromSpec('deleteSeason') },
    async (req, reply) => {
      settled(await deleteSeason(db, req.userId, req.params.id, new Date()))
      return reply.code(204).send()
    },
  )

  done()
}
