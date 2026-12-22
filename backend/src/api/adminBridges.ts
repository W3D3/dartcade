// The admin Bridges page's data (schema/api-v1.yaml, getAdminBridges): every board's bridge and the counts it charts.
import type { FastifyInstance } from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import type { components } from '../schema/api.js'
import { requireAdmin } from '../auth/admin.js'
import { requireAuth } from '../auth/middleware.js'
import { allBridges } from '../db/boardDiagnostics.js'
import { bridgesPerHour } from '../db/onlineSamples.js'
import { bridgeConnections } from '../bridge-gw/connections.js'
import { cameraHealth } from '../boards/cameraHealth.js'
import { bridgeUpdates } from '../boards/bridgeUpdate.js'
import { bridgeRow, bridgesView, latestOf, type LiveBridge } from '../boards/adminBridges.js'
import type { BridgeReleases } from '../boards/bridgeRelease.js'
import { worstVerdict } from '../shared/cameraHealth.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

type Opts = { db: Kysely<Database>; bridgeReleases: Pick<BridgeReleases, 'offers'>; now?: () => number }

/** The answer reads every board and a week of samples: one is reused for this long. */
export const CACHE_MS = 30_000
const WEEK_MS = 7 * 86_400_000

function liveOf(boardId: string): LiveBridge | null {
  const conn = bridgeConnections.get(boardId)
  if (!conn?.helloReceived) return null
  const health = cameraHealth.get(boardId)
  return {
    version: conn.bridgeVersion ?? null,
    source: conn.detectionSource ?? null,
    level: conn.bridgeLevel ?? 1,
    bmVersion: conn.bmVersion,
    updatable: conn.bridgeUpdatable,
    camera: health && health.cameras.length > 0 ? worstVerdict(health.cameras) : null,
    updateStatus: bridgeUpdates.get(boardId),
  }
}

export function adminBridgesApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db, bridgeReleases, now = Date.now } = opts
  let cached: { at: number; body: Promise<components['schemas']['AdminBridges']> } | null = null

  async function build(at: Date) {
    const offers = bridgeReleases.offers()
    const [boards, hourly] = await Promise.all([allBridges(db), bridgesPerHour(db, new Date(at.getTime() - WEEK_MS))])
    return bridgesView(
      boards.map(b => bridgeRow(b, liveOf(b.id), offers, at)),
      latestOf(offers),
      hourly,
      at,
    )
  }

  app.get<Route<'getAdminBridges'>>(
    '/api/admin/bridges',
    { preValidation: [requireAuth, requireAdmin], schema: fromSpec('getAdminBridges') },
    async () => {
      if (!cached || now() - cached.at >= CACHE_MS) {
        const entry = { at: now(), body: build(new Date(now())) }
        cached = entry
        // A failed query is not kept
        entry.body.catch(() => {
          if (cached === entry) cached = null
        })
      }
      return cached.body
    },
  )
  done()
}
