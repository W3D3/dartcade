// bridge.telemetry: what a bridge counted and the warnings it logged, re-emitted as this server's own
// metrics and log lines, so they reach the OpenTelemetry export (when an endpoint is set) and the
// server's log with everything else. Bridges need no collector or credentials of their own.
import type { Attributes } from '@opentelemetry/api'
import { log } from '../log.js'
import type { BridgeDiagnostics } from '../db/boardDiagnostics.js'
import type { BridgeTelemetryMessageSchema } from '../schema/zod.js'
import type { z } from 'zod'
import {
  bridgeAckLag,
  bridgeBacklog,
  bridgeBmLinks,
  bridgeDarts,
  bridgeFrames,
  bridgeLogs,
  bridgeRefusedFrames,
  bridgeTakeoutDuration,
} from '../telemetry/metrics.js'

export type BridgeTelemetry = z.infer<typeof BridgeTelemetryMessageSchema>['data']

/** Which bridge sent it. The metrics carry only the low-cardinality parts; the log lines the board too. */
export interface TelemetrySource {
  boardId: string
  bridgeVersion: string | null
  bmVersion: string | null
  os: string | null
  bmFlavour: BridgeDiagnostics['bm_flavour'] | null
}

/** Log lines re-emitted per batch: a bridge stuck in a warning loop can't flood the server's log. */
export const MAX_LOGS_PER_BATCH = 20

export function emitTelemetry(t: BridgeTelemetry, src: TelemetrySource): void {
  const attrs: Attributes = {
    'bridge.version': src.bridgeVersion ?? 'unknown',
    'bm.flavour': src.bmFlavour ?? 'unknown',
    os: src.os ?? 'unknown',
  }
  const c = t.counters
  bridgeBmLinks.add(c.bm_connects, { ...attrs, 'bm.link': 'up' })
  bridgeBmLinks.add(c.bm_disconnects, { ...attrs, 'bm.link': 'down' })
  bridgeFrames.add(c.ws_frames, { ...attrs, 'bm.path': 'ws' })
  bridgeFrames.add(c.poll_frames, { ...attrs, 'bm.path': 'poll' })
  bridgeDarts.add(c.darts, attrs)
  bridgeRefusedFrames.add(c.refused_frames, attrs)
  for (const ms of t.takeout_ms) bridgeTakeoutDuration.record(ms / 1000, attrs)
  bridgeBacklog.record(t.outbox, attrs)
  if (t.ack_lag_ms !== undefined) bridgeAckLag.record(t.ack_lag_ms / 1000, attrs)

  const shown = t.logs.slice(-MAX_LOGS_PER_BATCH)
  const dropped = t.logs_dropped + t.logs.length - shown.length
  for (const level of ['warn', 'error'] as const) {
    const n = t.logs.filter(l => l.level === level).length
    if (n > 0) bridgeLogs.add(n, { ...attrs, 'log.level': level })
  }
  if (dropped > 0) bridgeLogs.add(dropped, { ...attrs, 'log.level': 'dropped' })
  const fields = {
    boardId: src.boardId,
    source: 'bridge',
    bridgeVersion: src.bridgeVersion,
    bmVersion: src.bmVersion,
    bmFlavour: src.bmFlavour,
    os: src.os,
  }
  for (const l of shown) log[l.level]({ ...fields, at: l.at }, `bridge: ${l.msg}`)
  if (dropped > 0) log.warn({ ...fields, dropped }, 'bridge: warnings left out of its telemetry')
}
