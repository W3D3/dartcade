import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { requireAuth } from '../auth/middleware.js'
import { listFriendActivity } from '../db/activity.js'
import { homeLobbies } from '../db/homeLobbies.js'
import { recentX01Legs } from '../db/ranked.js'
import { PROFILE_AVERAGE_LEGS } from '../shared/avgClass.js'
import { homeForm } from '../stats/homeForm.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

type Opts = FastifyPluginOptions & { db: Kysely<Database> }

/** What the Home page shows: your X01 form, your friends' lobbies and what they did lately. */
export function homeApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db } = opts
  const auth = { preValidation: requireAuth }

  app.get<Route<'getHomeLobbies'>>('/api/home/lobbies', { ...auth, schema: fromSpec('getHomeLobbies') }, async req => ({
    lobbies: await homeLobbies(db, req.userId),
  }))

  app.get<Route<'getHomeActivity'>>('/api/home/activity', { ...auth, schema: fromSpec('getHomeActivity') }, async req => ({
    events: (await listFriendActivity(db, req.userId)).map(({ createdAt, ...e }) => ({ ...e, at: createdAt.toISOString() })),
  }))

  app.get<Route<'getHomeForm'>>('/api/home/form', { ...auth, schema: fromSpec('getHomeForm') }, async req => {
    const legs = await recentX01Legs(db, [req.userId], 2 * PROFILE_AVERAGE_LEGS)
    return homeForm(legs.get(req.userId) ?? null)
  })

  done()
}
