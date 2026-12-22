// The admin Bridges page (`#/admin/bridges`): loading, the words for each value, and the table's filters,
// which live in the address (?status=&version=&os=&source=&channel=&q=) so a filtered view can be shared.
import { api } from '$lib/api'
import type { components } from '$lib/api/schema'
import { relativeTime } from '$lib/home/view'
import { bridgeChannel } from '$shared/bridgeChannels.js'

export type AdminBridges = components['schemas']['AdminBridges']
export type AdminBridge = components['schemas']['AdminBridge']
export type BridgeCount = components['schemas']['AdminBridgeCount']

export async function loadBridges(): Promise<AdminBridges | null> {
  const res = await api.GET('/api/admin/bridges')
  return res.data ?? null
}

const OS_NAMES: Record<string, string> = { linux: 'Linux', darwin: 'macOS', windows: 'Windows' }
const ARCH_NAMES: Record<string, string> = { amd64: 'x64', arm64: 'ARM64', arm: 'ARM' }

/** "linux/arm64" → "Linux ARM64". */
export function osLabel(key: string): string {
  if (key === 'unknown') return 'Unknown'
  const [os = '', arch = ''] = key.split('/')
  return `${OS_NAMES[os] ?? os} ${ARCH_NAMES[arch] ?? arch}`.trim()
}

const SOURCE_LABELS: Record<string, string | undefined> = {
  'board-manager': 'Board Manager',
  cameras: 'Dartcade Vision',
  unknown: 'Unknown',
}
export const sourceLabel = (key: string): string => SOURCE_LABELS[key] ?? key
const LAST_SEEN_LABELS: Record<string, string | undefined> = {
  online: 'Online now',
  day: 'Under a day',
  week: '1–7 days',
  month: '7–30 days',
  older: 'Over 30 days',
  never: 'Never connected',
}
export const versionLabel = (key: string): string => (key === 'unknown' ? 'Unknown' : key)
export const lastSeenLabel = (key: string): string => LAST_SEEN_LABELS[key] ?? key
export const levelLabel = (key: string): string => (key === 'unknown' ? 'Unknown' : `Level ${key}`)
export const channelLabel = (id: string): string => bridgeChannel(id).label

export const osKey = (b: AdminBridge): string => (b.os ? `${b.os}/${b.arch ?? '?'}` : 'unknown')
export const versionKey = (b: AdminBridge): string => b.version ?? 'unknown'
export const sourceKey = (b: AdminBridge): string => b.source ?? 'unknown'

/** "Online", "Never", else how long ago it was last connected ("3 d"). */
export function seenText(b: AdminBridge, now: Date): string {
  if (b.online) return 'Online'
  return b.seenAt === null ? 'Never' : relativeTime(new Date(b.seenAt), now)
}

export const STATUSES = ['', 'online', 'offline'] as const
export type BridgeFilters = {
  q: string
  status: (typeof STATUSES)[number]
  version: string
  os: string
  source: string
  channel: string
}
const KEYS = ['q', 'status', 'version', 'os', 'source', 'channel'] as const
export const NO_FILTERS: BridgeFilters = { q: '', status: '', version: '', os: '', source: '', channel: '' }

export function filtersFrom(query: string): BridgeFilters {
  const p = new URLSearchParams(query)
  const get = (key: (typeof KEYS)[number]) => p.get(key) ?? ''
  const status = get('status')
  return {
    q: get('q'),
    status: STATUSES.find(s => s === status) ?? '',
    version: get('version'),
    os: get('os'),
    source: get('source'),
    channel: get('channel'),
  }
}

/** The query string for the filters set, in a fixed order. */
export function filtersQuery(f: BridgeFilters): string {
  const p = new URLSearchParams()
  for (const k of KEYS) if (f[k]) p.set(k, f[k])
  return p.toString()
}

export function matches(b: AdminBridge, f: BridgeFilters): boolean {
  const q = f.q.trim().toLowerCase()
  return (
    (!q || b.name.toLowerCase().includes(q) || b.owner.name.toLowerCase().includes(q) || b.id.toLowerCase() === q) &&
    (f.status === '' || b.online === (f.status === 'online')) &&
    (!f.version || versionKey(b) === f.version) &&
    (!f.os || osKey(b) === f.os) &&
    (!f.source || sourceKey(b) === f.source) &&
    (!f.channel || b.channel === f.channel)
  )
}

export const CAMERA_LABELS: Record<NonNullable<AdminBridge['camera']>, string> = {
  ok: 'Cameras OK',
  behind: 'Cameras behind',
  moved: 'Camera moved',
  stopped: 'Camera stopped',
}
