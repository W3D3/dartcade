// What a connected bridge reports about itself besides its events: bridge.diagnostics (the latest kept
// per board) and bridge.telemetry (re-emitted as the server's logs and metrics). One per connection,
// holding what the two need between messages.
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { saveBridgeSeen, saveDiagnostics, telemetryEnabled, type BridgeDiagnostics, type KeptHello } from '../db/boardDiagnostics.js'
import { log, warn } from '../log.js'
import { BridgeDiagnosticsMessageSchema, BridgeTelemetryMessageSchema } from '../schema/zod.js'
import { clockSkewS, CLOCK_SKEW_WARN_S } from '../shared/boardDiagnostics.js'
import { bridgeClockSkew } from '../telemetry/metrics.js'
import { emitTelemetry } from './telemetry.js'

/** Diagnostics closer together than this are dropped: a bridge sends one per connect and every 5 minutes. */
const DIAGNOSTICS_MIN_GAP_MS = 30_000
/** Telemetry closer together than this is dropped: a bridge sends a batch a minute. */
const TELEMETRY_MIN_GAP_MS = 20_000
/** A full batch (50 log lines of 300 characters, 100 takeouts) is about 25 KB. */
export const MAX_TELEMETRY_BYTES = 64 * 1024

export class BridgeReports {
  private diagnosticsAt = 0
  private telemetryAt = 0
  // The telemetry's source: versions and OS from the hello, the flavour from the latest diagnostics
  private bridgeVersion: string | null = null
  private bmVersion: string | null = null
  private os: string | null = null
  private bmFlavour: BridgeDiagnostics['bm_flavour'] | null = null

  constructor(private readonly db: Kysely<Database>) {}

  /** Keeps the hello for the telemetry, and its source and level for the admin Bridges page. */
  hello(boardId: string, h: { bridgeVersion: string | null; bmVersion: string | null; os: string | null } & KeptHello): void {
    ;({ bridgeVersion: this.bridgeVersion, bmVersion: this.bmVersion, os: this.os } = h)
    this.seen(boardId, { source: h.source, level: h.level })
  }

  /** The bridge said hello or went: when it was last connected, for the admin Bridges page. */
  seen(boardId: string, hello?: KeptHello): void {
    saveBridgeSeen(this.db, boardId, new Date(), hello).catch((err: unknown) =>
      log.error({ boardId, err }, 'saving bridge last seen failed'),
    )
  }

  /** Keeps the report for the owner's Boards page and bug reports; the first of a connection is logged. */
  diagnostics(boardId: string, msg: unknown): void {
    const r = BridgeDiagnosticsMessageSchema.safeParse(msg)
    if (!r.success) {
      warn('Ignoring bridge diagnostics that do not match the schema', { boardId, issues: r.error.issues.slice(0, 3) })
      return
    }
    const now = Date.now()
    if (now - this.diagnosticsAt < DIAGNOSTICS_MIN_GAP_MS) return
    const first = this.diagnosticsAt === 0
    this.diagnosticsAt = now
    const d = r.data.data
    this.bmFlavour = d.bm_flavour
    const skew = clockSkewS(d, new Date(now))
    if (skew !== null) {
      bridgeClockSkew.record(skew, { 'bridge.version': d.bridge_version, 'bm.flavour': d.bm_flavour, os: d.os })
      if (first && Math.abs(skew) > CLOCK_SKEW_WARN_S) log.warn({ boardId, clockSkewS: skew }, "bridge clock is off from the server's")
    }
    if (first) {
      const { bridge_version, bm_version, bm_flavour, bm_flavour_from, os, arch, run_mode, container } = d
      log.info(
        {
          boardId,
          bridgeVersion: bridge_version,
          bmVersion: bm_version,
          bmFlavour: bm_flavour,
          bmFlavourFrom: bm_flavour_from,
          os,
          arch,
          runMode: run_mode,
          container,
        },
        'bridge diagnostics',
      )
    }
    saveDiagnostics(this.db, boardId, d, new Date(now)).catch((err: unknown) =>
      log.error({ boardId, err }, 'saving bridge diagnostics failed'),
    )
  }

  /** Re-emits a batch, unless it is over the size cap, too soon after the last, or the owner turned it off. */
  async telemetry(boardId: string, raw: Buffer, msg: unknown): Promise<void> {
    const now = Date.now()
    if (raw.length > MAX_TELEMETRY_BYTES || now - this.telemetryAt < TELEMETRY_MIN_GAP_MS) return
    const r = BridgeTelemetryMessageSchema.safeParse(msg)
    if (!r.success) {
      warn('Ignoring bridge telemetry that does not match the schema', { boardId, issues: r.error.issues.slice(0, 3) })
      return
    }
    this.telemetryAt = now
    if (!(await telemetryEnabled(this.db, boardId))) return
    const { bridgeVersion, bmVersion, os, bmFlavour } = this
    emitTelemetry(r.data.data, { boardId, bridgeVersion, bmVersion, os, bmFlavour })
  }
}
