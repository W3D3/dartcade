// A bridge.diagnostics report in words: the Boards page's Diagnostics card, its Copy button and
// the bug-report mail all show the same lines. The shape is adbridge-v1.json's BridgeDiagnosticsData
// (this folder imports nothing outside it).

interface PathStats {
  frames: number
  darts: number
  refused: number
  beds_upper: number
  beds_camel: number
  last_bed?: string
}

export interface DiagnosticsReport {
  bridge_version: string
  os: string
  arch: string
  run_mode: 'service' | 'foreground'
  container: boolean
  uptime_s: number
  sent_at?: string
  bm_version: string
  bm_flavour: 'headless' | 'desktop' | 'unknown'
  bm_flavour_from: 'process' | 'remote' | 'none'
  cameras: { count: number; width?: number; height?: number; fps?: number }
  paths: { ws: PathStats; poll: PathStats }
}

/** Which Autodarts runs the Board Manager, in words. */
export const FLAVOUR: Record<DiagnosticsReport['bm_flavour'], string> = {
  headless: 'headless service',
  desktop: 'Autodarts Desktop app',
  unknown: 'unknown kind',
}

const FLAVOUR_FROM: Record<DiagnosticsReport['bm_flavour_from'], string> = {
  process: 'seen running on the bridge’s machine',
  remote: 'on another machine, the bridge cannot tell which',
  none: 'no Autodarts process visible to the bridge',
}

function duration(s: number): string {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h > 0 ? `${h}h ${m}m` : `${m}m`
}

function path(p: PathStats): string {
  const last = p.last_bed === undefined ? '' : `, last "${p.last_bed}"`
  return `${p.frames} frames, ${p.darts} darts, ${p.refused} refused; beds ${p.beds_upper} Capitalised / ${p.beds_camel} camelCase${last}`
}

/** A bridge clock further off than this gets a warning: its events' times are wrong by as much. */
export const CLOCK_SKEW_WARN_S = 60

/** How far the bridge's clock was ahead of the server's when it sent the report, in seconds; null when it did not say. */
export function clockSkewS(d: DiagnosticsReport, receivedAt: Date): number | null {
  if (!d.sent_at) return null
  return Math.round((Date.parse(d.sent_at) - receivedAt.getTime()) / 100) / 10
}

/** "4 min 10 s ahead of the server", "in step with the server" (within 2 s, a round trip). */
export function clockText(skewS: number): string {
  const s = Math.round(Math.abs(skewS))
  if (s <= 2) return 'in step with the server'
  const m = Math.floor(s / 60)
  const amount = m > 0 ? `${m} min${s % 60 ? ` ${s % 60} s` : ''}` : `${s} s`
  return `${amount} ${skewS > 0 ? 'ahead of' : 'behind'} the server`
}

/** The report as label and value rows; with the time it arrived, how far the bridge's clock was off. */
export function diagnosticsLines(d: DiagnosticsReport, receivedAt: Date | null): [string, string][] {
  const { count, width, height, fps } = d.cameras
  const size = width && height ? ` at ${width}×${height}` : ''
  const rate = fps ? `, ${fps} fps` : ''
  return [
    [
      'Bridge',
      `${d.bridge_version} on ${d.os}/${d.arch}, ${d.run_mode}${d.container ? ' in a container' : ''}, up ${duration(d.uptime_s)}`,
    ],
    ['Board Manager', `${d.bm_version}, ${FLAVOUR[d.bm_flavour]} (${FLAVOUR_FROM[d.bm_flavour_from]})`],
    ['Cameras', `${count}${size}${rate}`],
    ['Events socket', path(d.paths.ws)],
    ['State poll', path(d.paths.poll)],
    ...clockRow(d, receivedAt),
  ]
}

function clockRow(d: DiagnosticsReport, receivedAt: Date | null): [string, string][] {
  const skew = receivedAt && clockSkewS(d, receivedAt)
  return skew === null ? [] : [['Clock', clockText(skew)]]
}

/** A plain-text block of one board's report, to paste into a bug report. */
export function diagnosticsText(board: string, d: DiagnosticsReport | null, receivedAt: string | null, online: boolean): string {
  const head = [`Board: ${board} (${online ? 'online' : 'offline'})`, `Reported: ${receivedAt ?? 'never'}`]
  const rows = d
    ? diagnosticsLines(d, receivedAt === null ? null : new Date(receivedAt)).map(([k, v]) => `${k}: ${v}`)
    : ['No report from its bridge yet (bridge too old or never connected).']
  return [...head, ...rows].join('\n')
}
