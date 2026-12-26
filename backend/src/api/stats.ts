import type { FastifyInstance, FastifyPluginOptions, FastifyRequest } from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { requireAuth } from '../auth/middleware.js'
import { countStatGames, countX01StatLegs, listStatGames, listX01StatGames, x01StatOptions } from '../db/history.js'
import { storedDetails, type Detail } from '../history/detail.js'
import { isOutMode, x01Legs } from '../stats/x01Legs.js'
import { gamesFor, x01Report } from '../stats/x01Stats.js'
import { atcReport } from '../stats/atc.js'
import { cricketReport } from '../stats/cricket.js'
import { hiloReport } from '../stats/hilo.js'
import { killerReport } from '../stats/killer.js'
import { bobs27Report } from '../stats/bobs27.js'
import { p121Report } from '../stats/p121.js'
import { STATS_MODES } from '../shared/statsModes.js'
import type { components } from '../schema/api.js'
import { loadFlagUser, modeAvailable } from '../flags/index.js'
import { notFound } from './errors.js'
import { requireFlag } from './flagGate.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

type Opts = FastifyPluginOptions & { db: Kysely<Database> }
type StatsPeriod = components['schemas']['StatsPeriod']

const PERIOD_DAYS: Record<StatsPeriod, number | null> = { days30: 30, days90: 90, all: null }
const DAY_MS = 24 * 60 * 60 * 1000
const isMode = <M extends Detail['mode']>(detail: Detail, mode: M): detail is Extract<Detail, { mode: M }> => detail.mode === mode

/** Where a period starts; undefined for all time. */
function since(period: StatsPeriod, now: Date): Date | undefined {
  const days = PERIOD_DAYS[period]
  return days === null ? undefined : new Date(now.getTime() - days * DAY_MS)
}

/** The Stats page (stats.enabled): the signed-in user's own numbers. The database picks the games
 *  (the filters, and only as many as the range needs); their stored details give the darts. */
export function statsApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db } = opts

  /** The user's games of a mode over a period, each with its stored detail (a game whose replay failed is left out);
   *  404 for a mode that is off for the user. */
  async function modeGames<M extends Detail['mode']>(req: FastifyRequest, mode: M, period: StatsPeriod) {
    if (!(await modeAvailable(mode, await loadFlagUser(db, req.userId)))) throw notFound()
    const list = await listStatGames(db, req.userId, mode, since(period, new Date()))
    const built = await storedDetails(db, list, (message, fields = {}) => req.log.warn(fields, message))
    return list.flatMap((game, i) => {
      const detail = built[i]?.detail
      return detail && isMode(detail, mode) ? [{ game, detail }] : []
    })
  }

  app.get<Route<'getX01Stats'>>('/api/stats/x01', { preValidation: requireAuth, schema: fromSpec('getX01Stats') }, async (req, reply) => {
    await requireFlag(db, 'stats.enabled', req.userId)
    const { range = 'legs50', kind = 'all' } = req.query
    const now = new Date()
    const played = await x01StatOptions(db, req.userId)
    const outModes = played.outs.filter(isOutMode)
    // A filter left out is the one played most
    const start = req.query.start ?? played.starts.at(0) ?? null
    const out = req.query.out ?? outModes.at(0) ?? null
    const options = { starts: [...played.starts].sort((a, b) => a - b), outModes }
    if (start === null || out === null) {
      return reply.send({ options, applied: { range, start, out, kind }, totalLegs: 0, ...x01Report([], range, now) })
    }
    const filter = { start, out, kind }
    const list = await listX01StatGames(db, req.userId, filter, gamesFor(range, now))
    const built = await storedDetails(db, list, (message, fields = {}) => req.log.warn(fields, message))
    // Counted from the stored details: after the range's games have theirs
    const totalLegs = await countX01StatLegs(db, req.userId, filter)
    // Games come newest first; so do their legs
    const legs = list.flatMap((game, i) => {
      const detail = built[i]?.detail
      return detail?.mode === 'x01' && game.mySeat !== null ? x01Legs(game, detail, game.mySeat).reverse() : []
    })
    return reply.send({ options, applied: { range, start, out, kind }, totalLegs, ...x01Report(legs, range, now) })
  })

  app.get<Route<'getStatsModes'>>(
    '/api/stats/modes',
    { preValidation: requireAuth, schema: fromSpec('getStatsModes') },
    async (req, reply) => {
      await requireFlag(db, 'stats.enabled', req.userId)
      const { range = 'days30' } = req.query
      // A mode that is off for the user (Killer by default) has no tab
      const user = await loadFlagUser(db, req.userId)
      const on = await Promise.all(STATS_MODES.map(mode => modeAvailable(mode, user)))
      const modes = STATS_MODES.filter((_, i) => on[i])
      const counts = await countStatGames(db, req.userId, modes, since(range, new Date()))
      return reply.send({ range, modes: modes.map(mode => ({ mode, games: counts.get(mode) ?? 0 })) })
    },
  )

  app.get<Route<'getAtcStats'>>('/api/stats/atc', { preValidation: requireAuth, schema: fromSpec('getAtcStats') }, async (req, reply) => {
    await requireFlag(db, 'stats.enabled', req.userId)
    const { range = 'days30' } = req.query
    return reply.send({ range, ...atcReport(await modeGames(req, 'atc', range)) })
  })

  app.get<Route<'getCricketStats'>>(
    '/api/stats/cricket',
    { preValidation: requireAuth, schema: fromSpec('getCricketStats') },
    async (req, reply) => {
      await requireFlag(db, 'stats.enabled', req.userId)
      const { range = 'days30' } = req.query
      return reply.send({ range, ...cricketReport(await modeGames(req, 'cricket', range)) })
    },
  )

  app.get<Route<'getP121Stats'>>(
    '/api/stats/p121',
    { preValidation: requireAuth, schema: fromSpec('getP121Stats') },
    async (req, reply) => {
      await requireFlag(db, 'stats.enabled', req.userId)
      const { range = 'days30' } = req.query
      return reply.send({ range, ...p121Report(await modeGames(req, 'p121', range)) })
    },
  )

  app.get<Route<'getKillerStats'>>(
    '/api/stats/killer',
    { preValidation: requireAuth, schema: fromSpec('getKillerStats') },
    async (req, reply) => {
      await requireFlag(db, 'stats.enabled', req.userId)
      const { range = 'days30' } = req.query
      return reply.send({ range, ...killerReport(await modeGames(req, 'killer', range)) })
    },
  )

  app.get<Route<'getHiloStats'>>(
    '/api/stats/hilo',
    { preValidation: requireAuth, schema: fromSpec('getHiloStats') },
    async (req, reply) => {
      await requireFlag(db, 'stats.enabled', req.userId)
      const { range = 'days30' } = req.query
      return reply.send({ range, ...hiloReport(await modeGames(req, 'hilo', range)) })
    },
  )

  app.get<Route<'getBobs27Stats'>>(
    '/api/stats/bobs27',
    { preValidation: requireAuth, schema: fromSpec('getBobs27Stats') },
    async (req, reply) => {
      await requireFlag(db, 'stats.enabled', req.userId)
      const { range = 'days30' } = req.query
      return reply.send({ range, ...bobs27Report(await modeGames(req, 'bobs27', range)) })
    },
  )

  done()
}
