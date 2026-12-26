// The admin Bridges page (GET /api/admin/bridges): each board's bridge as one row, live state over what
// the database kept, and the counts the page charts. Pure, so the counting rules are tested without a server.
import semver from 'semver'
import type { components } from '../schema/api.js'
import type { BridgeBoard, KeptHello } from '../db/boardDiagnostics.js'
import { bridgeUpdateFor, type BridgeOffers } from './bridgeRelease.js'
import { BRIDGE_CHANNELS, bridgeChannel, DEFAULT_BRIDGE_CHANNEL } from '../shared/bridgeChannels.js'
import { clockSkewS } from '../shared/boardDiagnostics.js'
import type { CameraVerdict } from '../shared/cameraHealth.js'

type AdminBridges = components['schemas']['AdminBridges']
type AdminBridge = components['schemas']['AdminBridge']
type Count = components['schemas']['AdminBridgeCount']

/** What a connected bridge says of itself; null when it is offline. */
export type LiveBridge = {
  version: string | null
  source: KeptHello['source'] | null
  level: number
  bmVersion: string | null
  updatable: boolean
  camera: CameraVerdict | null
  updateStatus: AdminBridge['updateStatus']
}

const DAY_MS = 86_400_000
/** Offline this long, the page counts a bridge as stale. */
export const STALE_DAYS = 7
export const LAST_SEEN = ['online', 'day', 'week', 'month', 'older'] as const

/** The newest stable release a level 2 bridge is offered: what "latest" means on the page. */
export const latestOf = (offers: BridgeOffers): string | null => offers.level2[DEFAULT_BRIDGE_CHANNEL]?.version ?? null

export function bridgeRow(b: BridgeBoard, live: LiveBridge | null, offers: BridgeOffers, now: Date): AdminBridge {
  const d = b.diagnostics
  const version = live?.version ?? d?.bridge_version ?? null
  const level = live?.level ?? b.level
  const source = live?.source ?? b.source
  const channel = bridgeChannel(b.channel).id
  const lastSeen = [b.seenAt, b.diagnosticsAt].reduce<Date | null>((last, t) => (t && (!last || t > last) ? t : last), null)
  return {
    id: b.id,
    name: b.name,
    owner: { id: b.ownerId, name: b.ownerName },
    createdAt: new Date(b.createdAt).toISOString(),
    online: live !== null,
    seenAt: live ? now.toISOString() : (lastSeen?.toISOString() ?? null),
    version,
    update: bridgeUpdateFor({ bridgeVersion: version, bridgeLevel: level ?? 1 }, offers, channel)?.version ?? null,
    os: d?.os ?? null,
    arch: d?.arch ?? null,
    runMode: d?.run_mode ?? null,
    container: d?.container ?? null,
    source,
    bmVersion: source === 'cameras' ? null : (live?.bmVersion ?? d?.bm_version ?? null) || null,
    bmFlavour: source === 'cameras' ? null : (d?.bm_flavour ?? null),
    channel,
    level,
    clockSkewS: d && b.diagnosticsAt ? clockSkewS(d, b.diagnosticsAt) : null,
    camera: live?.camera ?? null,
    updatable: live?.updatable ?? false,
    updateStatus: live?.updateStatus ?? null,
    diagnostics: d,
    diagnosticsAt: b.diagnosticsAt?.toISOString() ?? null,
  }
}

function lastSeenOf(r: AdminBridge, now: Date): (typeof LAST_SEEN)[number] {
  if (r.online) return 'online'
  // bridgesView drops a never-connected row first; this only narrows the type
  if (r.seenAt === null) return 'older'
  const days = (now.getTime() - Date.parse(r.seenAt)) / DAY_MS
  return days < 1 ? 'day' : days < STALE_DAYS ? 'week' : days < 30 ? 'month' : 'older'
}

/** Counts per key, most first (ties by key), or in `order` when given; keys with no bridge are left out. */
function countBy(rows: AdminBridge[], key: (r: AdminBridge) => string | null, order?: readonly string[]): Count[] {
  const counts = new Map<string, number>()
  for (const r of rows) {
    const k = key(r)
    if (k !== null) counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  const list = [...counts].map(([k, count]) => ({ key: k, count }))
  if (order) return list.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
  return list.sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
}

function versionState(version: string, latest: string | null): components['schemas']['AdminBridgeVersionCount']['state'] {
  if (!latest || !semver.valid(version)) return 'unknown'
  return semver.eq(version, latest) ? 'latest' : semver.gt(version, latest) ? 'ahead' : 'outdated'
}

/** The rows sorted for the table (online first, then the latest seen) and every count the page shows.
 * A board whose bridge never connected is left out of both, so tiles and rows agree. */
export function bridgesView(
  allRows: AdminBridge[],
  latest: string | null,
  onlineHourly: AdminBridges['onlineHourly'],
  now: Date,
): AdminBridges {
  const rows = allRows.filter(r => r.online || r.seenAt !== null)
  const valid = (v: string | null): v is string => v !== null && semver.valid(v) !== null
  // Releases newest first, then dev builds and unknown by name
  const byVersion = (a: string, b: string): number =>
    valid(a) && valid(b) ? semver.rcompare(a, b) : Number(!valid(a)) - Number(!valid(b)) || a.localeCompare(b)
  const versions = countBy(rows, r => r.version ?? 'unknown')
    .map(c => ({ ...c, state: versionState(c.key, latest) }))
    .sort((a, b) => byVersion(a.key, b.key))
  const seen = (r: AdminBridge) => (r.seenAt ? Date.parse(r.seenAt) : -Infinity)
  return {
    latest,
    totals: {
      total: rows.length,
      online: rows.filter(r => r.online).length,
      stale: rows.filter(r => ['month', 'older'].includes(lastSeenOf(r, now))).length,
      onLatest: latest === null ? null : rows.filter(r => valid(r.version) && semver.gte(r.version, latest)).length,
      early: rows.filter(r => r.channel !== DEFAULT_BRIDGE_CHANNEL).length,
      cameras: rows.filter(r => r.source === 'cameras').length,
    },
    versions,
    os: countBy(rows, r => (r.os ? `${r.os}/${r.arch ?? '?'}` : 'unknown')),
    sources: countBy(rows, r => r.source ?? 'unknown'),
    bmVersions: countBy(rows, r => (r.source === 'cameras' ? null : r.bmVersion)),
    levels: countBy(rows, r => (r.level === null ? 'unknown' : String(r.level))).sort((a, b) =>
      a.key === 'unknown' ? 1 : b.key === 'unknown' ? -1 : Number(a.key) - Number(b.key),
    ),
    channels: countBy(
      rows,
      r => r.channel,
      BRIDGE_CHANNELS.map(c => c.id),
    ),
    lastSeen: countBy(rows, r => lastSeenOf(r, now), LAST_SEEN),
    onlineHourly,
    bridges: [...rows].sort((a, b) => Number(b.online) - Number(a.online) || seen(b) - seen(a) || a.name.localeCompare(b.name)),
  }
}
