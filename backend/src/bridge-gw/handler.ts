import { withSpan } from '../telemetry/trace.js'
import { bridgeEventLag, bridgeEvents } from '../telemetry/metrics.js'
import { log, warn } from '../log.js'
import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { SocketStream } from '@fastify/websocket'
import type { WebSocket } from 'ws'
import { bridgeConnections, type BridgeConn, type DetectionSource } from './connections.js'
import type { SessionEngine } from '../session/engine.js'
import { insertBridgeEvent, getBoardByTokenHash, updateBoardHardwareId } from '../db/queries.js'
import { BridgeReports } from './reports.js'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { BridgeCloseCode } from '../schema/bridge-close.js'
import { z } from 'zod'
import {
  BaseEnvelopeSchema,
  BigScreenStatusMessageSchema,
  BmResponseMessageSchema,
  BridgeSourceResultMessageSchema,
  VisionResponseMessageSchema,
  WebhookResultMessageSchema,
  BridgeUpdateStatusMessageSchema,
  CameraHealthMessageSchema,
  VisionSampleMessageSchema,
  CamerasStatusMessageSchema,
  CameraStillMessageSchema,
  WledEffectsMessageSchema,
  WledFoundMessageSchema,
  WledStatusMessageSchema,
} from '../schema/zod.js'
import { cameraStills, type CameraStills } from '../camera/store.js'
import { lightsStore, type LightsStore, type FoundDevice } from '../lights/store.js'
import { onceGone } from '../util/socket.js'
import { hashBoardToken } from '../boards/token.js'
import { bigScreenState as defaultBigScreenState, type BigScreenState } from '../boards/bigScreenState.js'
import { motionState as defaultMotionState, type MotionState } from '../boards/motionState.js'
import { cameraHealth as defaultCameraHealth, type CameraHealthStore } from '../boards/cameraHealth.js'
import { cameraStatus as defaultCameraStatus, type CameraStatus } from '../boards/cameraStatus.js'
import { bridgeUpdates as defaultBridgeUpdates, type BridgeUpdates } from '../boards/bridgeUpdate.js'
import type { SampleCollector } from '../detection/collector.js'

export { bridgeConnections }

type Opts = FastifyPluginOptions & {
  engine: SessionEngine
  db: Kysely<Database>
  /** A board's bridge connected or dropped (the lobbies that use it). */
  onBoardPresence?: (boardId: string) => void
  /** A board's bridge said hello (connected, with its versions) or dropped: its owner's Boards page shows it. */
  onBoardStatus?: (ownerUserId: string, boardId: string, online: boolean) => void
  /** A board has a new camera still (its games' pages fetch it). */
  onCameraStill?: OnCameraStill
  /** Keeps camera darts as training data; omitted when collection is off. */
  samples?: SampleCollector
  /** Where wled devices found on a board's network are kept (tests pass their own). */
  lights?: LightsStore
  /** The bridge said hello: its board id (the lights service probes it once it can). A rejection is
   *  logged by callHook, never left unhandled. */
  onBridgeHello?: (boardId: string) => void | Promise<void>
  /** A bridge event was applied to the game. A rejection is logged by callHook, never left unhandled. */
  onBoardEvent?: (boardId: string, kind: string, data: unknown) => void | Promise<void>
  /** Where the helpers' reports are kept (tests pass their own). */
  bigScreenState?: BigScreenState
  /** Where each board's motion state is kept (tests pass their own). */
  motionState?: MotionState
  /** The board's big-screen helper just started (a desktop login): auto mode opens the screen. A
   *  rejection is logged by callHook, never left unhandled. */
  onBigScreenStartup?: (boardId: string) => void | Promise<void>
  /** The lights store has fresh devices for this board, after a scan or a probe. A rejection is
   *  logged by callHook, never left unhandled. */
  onLightsFound?: (boardId: string, devices: FoundDevice[]) => void | Promise<void>
}

export type OnCameraStill = (boardId: string, cam: number, version: number) => void

// The envelope fields an event is stored and acked by (schema/adbridge-v1.json). The rest
// of BaseEnvelope (bm_version, recv_mono_ns, …) isn't required, as before.
const EnvelopeSchema = BaseEnvelopeSchema.pick({ v: true, seq: true, kind: true, bridge_id: true, boot_id: true, recv_wall: true }).extend({
  board_id: z.string().optional(),
  data: z.unknown(),
})

export function parseEnvelope(msg: unknown): z.output<typeof EnvelopeSchema> | null {
  const r = EnvelopeSchema.safeParse(msg)
  if (r.success) return r.data
  // Not acked, so the bridge's next (cumulative) ack covers it: this warning is the only trace
  const id = EventIdSchema.parse(msg)
  warn('Ignoring a bridge event whose envelope does not match the schema', { ...id, issues: r.error.issues })
  return null
}

// What identifies an event in a log line, as far as the message has it
const EventIdSchema = z.object({ kind: z.unknown(), seq: z.unknown() }).partial().catch({})

// bridge.hello is informational: each field is kept or dropped on its own
const nonEmpty = z.string().min(1).nullable().catch(null)
// The Boards page links to this URL (the backend never fetches it): only an http(s)
// origin is kept, never a path, query or another scheme
const BmOrigin = z.string().transform((s, ctx) => {
  try {
    const u = new URL(s)
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.origin
  } catch {
    /* not a URL */
  }
  ctx.addIssue({ code: 'custom', message: 'not an http(s) URL' })
  return z.NEVER
})
const HelloSchema = z
  .object({
    bridge_version: nonEmpty.default(null),
    source: z.enum(['board-manager', 'cameras']).catch('board-manager').default('board-manager'),
    bm_version: nonEmpty.default(null),
    bm_url: BmOrigin.nullable().catch(null).default(null),
    updatable: z.boolean().catch(false).default(false),
    bm_up: z.boolean().nullable().catch(null).default(null),
    os: nonEmpty.default(null),
    arch: nonEmpty.default(null),
    level: z.number().int().min(1).catch(1).default(1),
  })
  .catch({
    bridge_version: null,
    source: 'board-manager',
    bm_version: null,
    bm_url: null,
    updatable: false,
    bm_up: null,
    os: null,
    arch: null,
    level: 1,
  })

export function parseHello(data: unknown): {
  bridgeVersion: string | null
  source: DetectionSource
  bmVersion: string | null
  bmUrl: string | null
  updatable: boolean
  bmUp: boolean | null
  os: string | null
  arch: string | null
  level: number
} {
  const h = HelloSchema.parse(data)
  return {
    bridgeVersion: h.bridge_version,
    source: h.source,
    bmVersion: h.bm_version,
    bmUrl: h.bm_url,
    updatable: h.updatable,
    bmUp: h.bm_up,
    os: h.os,
    arch: h.arch,
    level: h.level,
  }
}

// The bridge's answers to the backend's requests: each settles its request at once
const AnswerSchema = z.discriminatedUnion('kind', [
  BmResponseMessageSchema,
  VisionResponseMessageSchema,
  BridgeSourceResultMessageSchema,
  WebhookResultMessageSchema,
])
const ANSWER_KINDS = new Set<string>(AnswerSchema.options.map(o => o.shape.kind.value))

// The bridge's keepalive (bridge/internal/transport): not an event, never acked. Only our
// pongs and acks keep the bridge connected, and the pong is queued behind the events like them:
// a connection whose events stopped going through gets dropped and redialled by the bridge.
const PingSchema = z.object({ ping: z.string() })

// High-rate kinds the games never read (the bridge's telemetry, bridge/internal/transport)
const TELEMETRY_KINDS = new Set(['bm.frame', 'motion'])

const BmLinkSchema = z.object({ up: z.boolean() })
const MotionStateSchema = z.object({
  state: z.enum(['stable', 'waiting', 'dart', 'hand', 'takeout']),
  takeout: z.enum(['partial', 'full']).optional(),
})

const MessageKindSchema = z.object({ kind: z.string(), data: z.unknown() }).partial()

/** A camera.still message: like bridge.hello, not an event (no seq, never acked or stored). */
function takeStill(boardId: string, msg: unknown, stills: CameraStills, onCameraStill?: OnCameraStill, samples?: SampleCollector): void {
  const r = CameraStillMessageSchema.safeParse(msg)
  if (!r.success) {
    warn('Ignoring a camera still that does not match the schema', { boardId, issues: r.error.issues.slice(0, 3) })
    return
  }
  const { cam, captured_at: capturedAt, content_type: contentType, data } = r.data.data
  const bytes = Buffer.from(data, 'base64')
  const version = stills.put(boardId, cam, { bytes, contentType, capturedAt })
  if (version === null) {
    warn('Ignoring a camera still over 1 MiB', { boardId, cam })
    return
  }
  onCameraStill?.(boardId, cam, version)
  samples?.still(boardId, r.data.data, bytes)
}
// A hook the lights service (or lobbies, via onBoardPresence et al.) plugs in: a thrown error or a
// rejected promise is logged and swallowed, so a bad hook can't close the bridge socket, get
// mislabeled as a game-apply failure, or skip the presence update that follows it.
function callHook(name: string, boardId: string, run: () => unknown): void {
  try {
    const result = run()
    if (result instanceof Promise) result.catch((err: unknown) => log.error({ hook: name, boardId, err }, 'lights hook failed'))
  } catch (err: unknown) {
    log.error({ hook: name, boardId, err }, 'lights hook failed')
  }
}

const TokenQuerySchema = z.object({ token: z.string() })

/**
 * The bridge's token: `Authorization: Bearer …`, or the `?token=` query of bridges from app releases
 * v0.3.0 and older (`inUrl`, logged on connect). Deprecated: drop the query once no bridge sends it.
 */
export function bridgeToken(authorization: string | undefined, query: unknown): { token?: string; inUrl?: true } {
  const bearer = authorization?.match(/^Bearer (.+)$/)?.[1]
  if (bearer) return { token: bearer }
  const q = TokenQuerySchema.safeParse(query)
  return q.success ? { token: q.data.token, inUrl: true } : {}
}

// handleBridgeConnection wires up a single bridge WebSocket. The message
// listener is attached synchronously and message *processing* is gated on the
// token lookup, so the bridge.hello the bridge sends immediately on connect is
// queued behind auth rather than dropped during the async lookup window.
export function handleBridgeConnection(
  socket: WebSocket,
  query: { token?: string; inUrl?: true },
  opts: {
    db: Kysely<Database>
    engine: SessionEngine
    onBoardPresence?: (boardId: string) => void
    onBoardStatus?: (ownerUserId: string, boardId: string, online: boolean) => void
    onCameraStill?: OnCameraStill
    /** Keeps camera darts as training data; omitted when collection is off. */
    samples?: SampleCollector
    /** Where camera stills are kept (tests pass their own). */
    stills?: CameraStills
    /** Where wled devices found on the board's network are kept (tests pass their own). */
    lights?: LightsStore
    /** The boards' Update bridge progress (tests pass their own). */
    bridgeUpdates?: BridgeUpdates
    /** The bridge said hello: its board id (the lights service probes this board once it can). */
    onBridgeHello?: (boardId: string) => void | Promise<void>
    /** A bridge event was applied to the game. */
    onBoardEvent?: (boardId: string, kind: string, data: unknown) => void | Promise<void>
    /** The lights store has fresh devices for this board, after a scan or a probe. */
    onLightsFound?: (boardId: string, devices: FoundDevice[]) => void | Promise<void>
    /** Where the helpers' reports are kept (tests pass their own). */
    bigScreenState?: BigScreenState
    /** Where each board's motion state is kept (tests pass their own). */
    motionState?: MotionState
    /** Where each board's camera health is kept (tests pass their own). */
    cameraHealth?: CameraHealthStore
    /** Where each camera source's cameras and settings are kept (tests pass their own). */
    cameraStatus?: CameraStatus
    /** The board's big-screen helper just started: auto mode opens the screen. */
    onBigScreenStartup?: (boardId: string) => void | Promise<void>
  },
): void {
  const {
    db,
    engine,
    stills = cameraStills,
    lights = lightsStore,
    bridgeUpdates = defaultBridgeUpdates,
    bigScreenState = defaultBigScreenState,
    motionState = defaultMotionState,
    cameraHealth = defaultCameraHealth,
    cameraStatus = defaultCameraStatus,
  } = opts
  // A board came online or dropped: its game and the lobbies using it show it
  const presence = (boardId: string) => {
    engine.onBoardPresence(boardId)
    opts.onBoardPresence?.(boardId)
  }
  const tokenHash = hashBoardToken(query.token ?? '')
  let ownerUserId: string | null = null

  const reports = new BridgeReports(db)

  const conn: BridgeConn = {
    ws: socket,
    boardDbId: null,
    hardwareBoardId: null,
    bridgeId: null,
    bootId: null,
    bmVersion: null,
    bmUrl: null,
    bridgeUpdatable: false,
    helloReceived: false,
    connectedAt: new Date(),
  }

  // Authenticate once. The result gates message processing below.
  const authed = getBoardByTokenHash(db, tokenHash)
    .then(board => {
      // Closed while its token was being checked: registering it now would leave the board online
      // for good (the close handler already ran, before the connection had a board)
      if (socket.readyState !== socket.OPEN) return false
      if (!board) {
        log.warn('bridge refused: unknown board token')
        socket.close(BridgeCloseCode.Unauthorized, 'unauthorized')
        return false
      }
      conn.hardwareBoardId = board.hardware_id ?? null
      ownerUserId = board.owner_user_id
      bridgeConnections.add(conn)
      bridgeConnections.register(conn, board.id)
      presence(board.id)
      return true
    })
    .catch((err: unknown) => {
      log.error({ err }, 'bridge refused: its board could not be looked up')
      socket.close(BridgeCloseCode.InternalError, 'internal error')
      return false
    })

  // Serialize all event processing for this connection to prevent race
  // conditions between rapidly-arriving events, and to hold messages until auth
  // resolves. The listener is registered synchronously so nothing is dropped.
  let eventQueue: Promise<void> = authed.then(() => {})
  // Set once storing an event failed: acks are cumulative on the bridge, so acking any later
  // event would drop the failed one from its outbox for good
  let failed = false

  // The answer to the silence sweep's ping: the bridge's reader is alive, whatever its send loop is busy with
  socket.on('pong', () => bridgeConnections.seen(conn))

  socket.on('message', (raw: Buffer) => {
    bridgeConnections.seen(conn)
    let parsed: unknown
    try {
      parsed = JSON.parse(raw.toString())
    } catch {
      return
    }
    // An answer to a request of the backend's settles at once: a command must not wait behind the game
    // events queued before it (only requests sent to this connection can match it)
    if (ANSWER_KINDS.has(MessageKindSchema.safeParse(parsed).data?.kind ?? '')) {
      const m = AnswerSchema.safeParse(parsed)
      if (m.success) bridgeConnections.respond(conn, m.data)
      return
    }
    eventQueue = eventQueue
      .then(async () => {
        if (failed) return
        const boardDbId = conn.boardDbId
        if (!boardDbId) return // unauthenticated (socket already closed)

        if (!conn.helloReceived) {
          const first = MessageKindSchema.safeParse(parsed)
          if (!first.success || first.data.kind !== 'bridge.hello') {
            log.warn({ boardId: boardDbId }, 'bridge refused: its first message was not bridge.hello')
            socket.close(BridgeCloseCode.BadHello, 'expected bridge.hello')
            return
          }
          const hello = parseHello(first.data.data)
          conn.helloReceived = true
          conn.bmVersion = hello.bmVersion
          conn.detectionSource = hello.source
          conn.bridgeVersion = hello.bridgeVersion
          conn.bmUrl = hello.bmUrl
          conn.bridgeUpdatable = hello.updatable
          conn.bridgeLevel = hello.level
          conn.bmUp = hello.bmUp
          reports.hello(boardDbId, hello)
          bridgeUpdates.hello(boardDbId, hello.bridgeVersion)
          log.info(
            {
              boardId: boardDbId,
              bridgeVersion: hello.bridgeVersion,
              source: hello.source,
              bmVersion: hello.bmVersion,
              os: hello.os,
              arch: hello.arch,
              bmUp: hello.bmUp,
              updatable: hello.updatable,
              level: hello.level,
            },
            'bridge connected',
          )
          if (query.inUrl)
            log.warn(
              { boardId: boardDbId, bridgeVersion: hello.bridgeVersion },
              'bridge sent its token in the URL, which is deprecated; update the bridge from the Boards page or reinstall it',
            )
          if (ownerUserId) opts.onBoardStatus?.(ownerUserId, boardDbId, true)
          callHook('onBridgeHello', boardDbId, () => opts.onBridgeHello?.(boardDbId))
          opts.samples?.announce(boardDbId)
          return
        }

        const ping = PingSchema.safeParse(parsed)
        if (ping.success) {
          socket.send(JSON.stringify({ pong: ping.data.ping }))
          return
        }

        const earlyKind = MessageKindSchema.safeParse(parsed).data?.kind
        if (earlyKind === 'camera.still') {
          takeStill(boardDbId, parsed, stills, opts.onCameraStill, opts.samples)
          return
        }
        if (earlyKind === 'wled.found') {
          const m = WledFoundMessageSchema.safeParse(parsed)
          if (m.success) {
            const { devices, scanned_at: scannedAt, probe_host: probeHost, probe_error: probeError, scan_error: scanError } = m.data.data
            if (probeHost !== undefined) lights.addProbe(boardDbId, probeHost, devices[0] ?? null, probeError)
            else lights.setFound(boardDbId, devices, new Date(scannedAt), scanError)
            callHook('onLightsFound', boardDbId, () => opts.onLightsFound?.(boardDbId, devices))
          }
          return
        }
        if (earlyKind === 'bridge.update.status') {
          const m = BridgeUpdateStatusMessageSchema.safeParse(parsed)
          if (!m.success) return
          bridgeUpdates.report(boardDbId, m.data.data)
          // The owner's Boards page refetches the board on this push, so it shows the progress
          if (ownerUserId) opts.onBoardStatus?.(ownerUserId, boardDbId, true)
          return
        }
        if (earlyKind === 'cameras.status') {
          const m = CamerasStatusMessageSchema.safeParse(parsed)
          if (!m.success) return
          cameraStatus.report(boardDbId, m.data.data)
          if (ownerUserId) opts.onBoardStatus?.(ownerUserId, boardDbId, true)
          return
        }
        if (earlyKind === 'wled.effects') {
          const m = WledEffectsMessageSchema.safeParse(parsed)
          if (m.success) {
            const { device_id: deviceId, ...effects } = m.data.data
            lights.setEffects(boardDbId, deviceId, effects)
          }
          return
        }
        if (earlyKind === 'wled.status') {
          const m = WledStatusMessageSchema.safeParse(parsed)
          if (m.success) lights.setStatus(boardDbId, m.data.data.device_id, { reachable: m.data.data.reachable, error: m.data.data.error })
          return
        }

        if (earlyKind === 'bridge.telemetry') {
          reports
            .telemetry(boardDbId, raw, parsed)
            .catch((err: unknown) => log.error({ boardId: boardDbId, err }, 'bridge telemetry failed'))
          return
        }
        if (earlyKind === 'bridge.diagnostics') {
          reports.diagnostics(boardDbId, parsed)
          return
        }
        if (earlyKind === 'vision.sample') {
          const m = VisionSampleMessageSchema.safeParse(parsed)
          if (m.success) opts.samples?.visionPart(boardDbId, m.data.data)
          else warn('Ignoring a vision sample that does not match the schema', { boardId: boardDbId, issues: m.error.issues.slice(0, 3) })
          return
        }
        if (earlyKind === 'camera.health') {
          const m = CameraHealthMessageSchema.safeParse(parsed)
          if (!m.success) return
          // The owner's Boards page refetches the board on this push: only when a camera's verdict changed
          if (cameraHealth.set(boardDbId, m.data.data, new Date()) && ownerUserId) opts.onBoardStatus?.(ownerUserId, boardDbId, true)
          return
        }

        if (earlyKind === 'bigscreen.status') {
          const m = BigScreenStatusMessageSchema.safeParse(parsed)
          if (!m.success) return
          const { startup, ...report } = m.data.data
          bigScreenState.set(boardDbId, { helper: report.helper, running: report.running })
          if (ownerUserId) opts.onBoardStatus?.(ownerUserId, boardDbId, true)
          // Only a helper that has just started opens it, and not over a window it found already open: a window the user closed stays closed until Start
          if (startup && report.helper && !report.running)
            callHook('onBigScreenStartup', boardDbId, () => opts.onBigScreenStartup?.(boardDbId))
          return
        }

        const env = parseEnvelope(parsed)
        if (!env) return
        const { seq, kind, bridge_id: bridgeId, boot_id: bootId, recv_wall: recvWall } = env
        const hardwareId = env.board_id
        const data = env.data ?? {}

        if (!conn.hardwareBoardId && hardwareId) {
          conn.hardwareBoardId = hardwareId
          await updateBoardHardwareId(db, boardDbId, hardwareId)
        }

        if (conn.bridgeId === null) {
          conn.bridgeId = bridgeId
          conn.bootId = bootId
        }

        // Acks name the boot: a restarted bridge replays an earlier boot's events, whose seqs
        // overlap its own

        // Not stored: one idle board sends tens of thousands a day and nothing reads them. Acking
        // it is safe: events run in order and stop at a failed store, so every earlier one is stored
        if (TELEMETRY_KINDS.has(kind)) {
          socket.send(JSON.stringify({ ack: seq, boot_id: bootId }))
          bridgeEvents.add(1, { outcome: 'telemetry' })
          return
        }

        // Kept in memory only (a state goes stale the moment it changes), sent by the bridge on change
        if (kind === 'motion.state') {
          const motion = MotionStateSchema.safeParse(data)
          if (motion.success) motionState.set(boardDbId, motion.data, new Date(recvWall).toISOString())
          socket.send(JSON.stringify({ ack: seq, boot_id: bootId }))
          bridgeEvents.add(1, { outcome: 'telemetry' })
          return
        }

        // Only what is stored gets a span: pings and telemetry would be most of the trace volume
        await withSpan('bridge.event', { 'message.kind': kind }, async () => {
          const { inserted, id } = await insertBridgeEvent(db, {
            bridge_id: bridgeId,
            boot_id: bootId,
            seq: BigInt(seq),
            board_id: hardwareId ?? conn.hardwareBoardId ?? boardDbId,
            recv_wall: new Date(recvWall),
            kind,
            data,
          })

          socket.send(JSON.stringify({ ack: seq, boot_id: bootId }))
          bridgeEvents.add(1, { outcome: inserted ? 'stored' : 'duplicate' })
          if (!inserted) return
          bridgeEventLag.record(Math.max(0, Date.now() - Date.parse(recvWall)) / 1000)

          bridgeConnections.recordEvent(boardDbId, { at: recvWall, kind, data })
          if (kind === 'bm.link') {
            // shortcut: an unacked bm.link replayed from an earlier boot can briefly show its state; the next one corrects it
            const link = BmLinkSchema.safeParse(data)
            if (link.success) {
              conn.bmUp = link.data.up
              if (!link.data.up) motionState.clear(boardDbId)
              if (ownerUserId) opts.onBoardStatus?.(ownerUserId, boardDbId, true)
            }
          }
          if (id !== null)
            opts.samples?.event(boardDbId, kind, data, id, { source: conn.detectionSource ?? 'board-manager', bmVersion: conn.bmVersion })

          // Already acked: a failure here (e.g. the game's log write) drops this input, so
          // name the board and event to keep the dropped dart traceable
          try {
            await engine.onBridgeEvent(boardDbId, kind, data, id)
          } catch (err: unknown) {
            log.error({ boardId: boardDbId, kind, seq, bridgeEventId: id, err }, 'Bridge event not applied to the game')
            return
          }
          callHook('onBoardEvent', boardDbId, () => opts.onBoardEvent?.(boardDbId, kind, data))
        })
      })
      .catch((err: unknown) => {
        failed = true
        log.error({ boardId: conn.boardDbId, err }, 'Bridge event processing error, closing so the bridge replays it')
        // The bridge reconnects and resends everything unacked
        socket.close(BridgeCloseCode.ServerError, 'internal error')
      })
  })

  onceGone(socket, (code, reason) => {
    const boardDbId = conn.boardDbId
    const sinceLastFrameMs = bridgeConnections.silentFor(conn)
    bridgeConnections.remove(conn)
    if (!boardDbId) return
    if (conn.helloReceived) reports.seen(boardDbId)
    log.info(
      {
        boardId: boardDbId,
        code,
        reason: reason || undefined,
        connectedMs: Date.now() - conn.connectedAt.getTime(),
        sinceLastFrameMs,
        replaced: bridgeConnections.isOnline(boardDbId),
      },
      'bridge disconnected',
    )
    // Its stills and devices would be old by the time it's back (a replaced connection leaves its successor's)
    if (!bridgeConnections.isOnline(boardDbId)) {
      stills.clear(boardDbId)
      opts.samples?.clear(boardDbId)
      lights.clear(boardDbId)
      bigScreenState.clear(boardDbId)
      motionState.clear(boardDbId)
      cameraHealth.clear(boardDbId)
      cameraStatus.clear(boardDbId)
    }
    presence(boardDbId)
    // Not at auth: the board's versions and Board Manager URL only arrive with the hello
    if (conn.helloReceived && ownerUserId) opts.onBoardStatus?.(ownerUserId, boardDbId, bridgeConnections.isOnline(boardDbId))
  })
}

export function bridgeGwPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { engine, db } = opts

  app.get('/bridge', { websocket: true }, (connection: SocketStream, req) => {
    handleBridgeConnection(connection.socket, bridgeToken(req.headers.authorization, req.query), {
      db,
      engine,
      onBoardPresence: opts.onBoardPresence,
      onBoardStatus: opts.onBoardStatus,
      onCameraStill: opts.onCameraStill,
      samples: opts.samples,
      lights: opts.lights,
      onBridgeHello: opts.onBridgeHello,
      onBoardEvent: opts.onBoardEvent,
      onLightsFound: opts.onLightsFound,
    })
  })
  done()
}
