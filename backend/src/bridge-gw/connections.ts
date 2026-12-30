import type { WebSocket } from 'ws'
import { BridgeCloseCode } from '../schema/bridge-close.js'
import type { components } from '../schema/api.js'
import type { BridgeHelloData } from '../schema/types.js'
import { randomUUID } from 'node:crypto'
import type { z } from 'zod'
import {
  FeedEventDataSchema,
  type BmRequestDataSchema,
  type BmResponseMessageSchema,
  type BridgeSourceResultMessageSchema,
  type VisionRequestDataSchema,
  type VisionResponseMessageSchema,
  type WebhookResultMessageSchema,
  type WebhookSendDataSchema,
} from '../schema/zod.js'
import { bmRequestDuration } from '../telemetry/metrics.js'
import { log } from '../log.js'
import type { NoAnswer } from '../shared/boardErrors.js'

export type BridgeConn = {
  ws: WebSocket
  boardDbId: string | null // boards.id ULID — engine key
  hardwareBoardId: string | null // board_id from wire — stored in bridge_events
  bridgeId: string | null
  bootId: string | null
  bmVersion: string | null
  /** From bridge.hello: where its darts come from (null until the hello). */
  detectionSource?: DetectionSource | null
  bridgeVersion?: string | null // from bridge.hello
  bmUrl: string | null
  /** From bridge.hello: it can update itself (bridge.update). */
  bridgeUpdatable: boolean
  /** From bridge.hello: the adbridge level it implements (1 for bridges that don't say). */
  bridgeLevel?: number
  /** Its socket to the Board Manager is up (bridge.hello, then each bm.link); null: the bridge doesn't say (0.13 and older). */
  bmUp?: boolean | null
  /** From bridge.hello: whether a source switch stops and starts Board Manager (managed) or the owner does
   *  (manual); null: the bridge doesn't say (older bridges). */
  boardManager?: BoardManagerControl | null
  helloReceived: boolean
  connectedAt: Date
}

/** Where a bridge's darts come from. */
export type DetectionSource = NonNullable<BridgeHelloData['source']>
/** Who stops and starts Board Manager when the source switches. */
export type BoardManagerControl = NonNullable<BridgeHelloData['board_manager']>

/** A bridge event as received. */
export type BoardEvent = { at: string; kind: string; data: unknown }

/** A Board Manager call the bridge makes for the backend (bm.request without its id). */
export type BmRequest = Omit<z.infer<typeof BmRequestDataSchema>, 'id'>
/** The bridge's answer to it. */
export type BmResponse = z.infer<typeof BmResponseMessageSchema>['data']

/** A calibration request to a bridge on its cameras (vision.request without its id). */
export type VisionRequest = Omit<z.infer<typeof VisionRequestDataSchema>, 'id'>
/** The bridge's answer to it. */
export type VisionResponse = z.infer<typeof VisionResponseMessageSchema>['data']
/** The bridge's answer to a bridge.source. */
export type SourceResult = z.infer<typeof BridgeSourceResultMessageSchema>['data']
/** A player's local webhook for the bridge to send (webhook.send without its id). */
export type WebhookSend = Omit<z.infer<typeof WebhookSendDataSchema>, 'id'>
/** The bridge's answer to it. */
export type WebhookResult = z.infer<typeof WebhookResultMessageSchema>['data']
/** An answer a bridge sends to a request of the backend's, as its message: its data carries the request's id. */
export type Answer =
  | z.infer<typeof BmResponseMessageSchema>
  | z.infer<typeof VisionResponseMessageSchema>
  | z.infer<typeof BridgeSourceResultMessageSchema>
  | z.infer<typeof WebhookResultMessageSchema>

type PendingRequest = { conn: BridgeConn; settle: (res: Answer | NoAnswer) => void }

/** An event of the Boards page live feed (BoardEvent in schema/api-v1.yaml). */
export type FeedEvent = components['schemas']['BoardEvent']

// Kinds worth surfacing in the Boards page live feed. High-rate frames
// (bm.frame, motion) are deliberately excluded.
const FEED_KINDS = ['dart.detected', 'dart.corrected', 'takeout.started', 'visit.cleared'] as const
function isFeedKind(k: string): k is FeedEvent['kind'] {
  return FEED_KINDS.some(f => f === k)
}
const FEED_LIMIT = 50

/** A bridge that sent nothing for this long is wedged, though its socket may stay open. From PING_LEVEL a pong to
 *  the sweep's WebSocket ping counts too: its messages wait behind its send loop and a slow uplink, while its reader
 *  answers a ping at once. */
export const BRIDGE_SILENCE_MS = 60_000

/** The adbridge level from which a bridge answers a WebSocket ping in time: older ones send a still or a live JPEG
 *  as one frame, which can hold the pong past its 5 s deadline on a slow uplink and drop the connection. */
export const PING_LEVEL = 5

export class BridgeConnections {
  private byBoard: Map<string, BridgeConn> = new Map()
  private all: Set<BridgeConn> = new Set()
  private feeds: Map<string, FeedEvent[]> = new Map()
  private pending: Map<string, PendingRequest> = new Map()
  private lastSeen: Map<BridgeConn, number> = new Map()

  add(conn: BridgeConn, now = Date.now()): void {
    this.all.add(conn)
    this.lastSeen.set(conn, now)
  }

  /** The bridge sent something (a message or a pong): it is alive. */
  seen(conn: BridgeConn, now = Date.now()): void {
    if (this.lastSeen.has(conn)) this.lastSeen.set(conn, now)
  }

  /** Drops the bridges that sent nothing for BRIDGE_SILENCE_MS, so a wedged one shows offline instead of online, and
   *  pings the others from PING_LEVEL, whose pong counts as seen. */
  closeSilent(now = Date.now()): void {
    for (const [conn, at] of this.lastSeen) {
      if (now - at <= BRIDGE_SILENCE_MS) {
        if ((conn.bridgeLevel ?? 1) >= PING_LEVEL) conn.ws.ping()
        continue
      }
      log.info({ boardId: conn.boardDbId, silentMs: now - at, connectedMs: now - conn.connectedAt.getTime() }, 'bridge silent, dropping it')
      conn.ws.terminate()
    }
  }

  /** Milliseconds since the bridge last sent anything; null for one never added (not authenticated). */
  silentFor(conn: BridgeConn, now = Date.now()): number | null {
    const at = this.lastSeen.get(conn)
    return at === undefined ? null : now - at
  }

  register(conn: BridgeConn, boardDbId: string): void {
    const existing = this.byBoard.get(boardDbId)
    if (existing && existing !== conn) {
      existing.ws.close(BridgeCloseCode.GoingAway, 'replaced by new connection')
      this.all.delete(existing)
    }
    conn.boardDbId = boardDbId
    this.byBoard.set(boardDbId, conn)
  }

  remove(conn: BridgeConn): void {
    this.all.delete(conn)
    this.lastSeen.delete(conn)
    // A replaced connection closes after its successor registered: keep the successor
    if (conn.boardDbId && this.byBoard.get(conn.boardDbId) === conn) this.byBoard.delete(conn.boardDbId)
    for (const p of this.pending.values()) if (p.conn === conn) p.settle('disconnected')
  }

  get(boardDbId: string): BridgeConn | undefined {
    return this.byBoard.get(boardDbId)
  }

  isOnline(boardDbId: string): boolean {
    return this.byBoard.has(boardDbId)
  }

  /** The connected bridge of each of these boards (a bridge fronts one board per connection). */
  connectedFor(boardDbIds: string[]): { boardDbId: string; conn: BridgeConn }[] {
    return boardDbIds.flatMap(boardDbId => {
      const conn = this.byBoard.get(boardDbId)
      return conn ? [{ boardDbId, conn }] : []
    })
  }

  /** Connected bridge sockets, and the boards they registered. */
  counts(): { bridges: number; boards: number } {
    return { bridges: this.all.size, boards: this.byBoard.size }
  }

  /** Sends a JSON message to the board's bridge; false when it's not connected (or hasn't said hello). */
  send(boardDbId: string, msg: object): boolean {
    const conn = this.byBoard.get(boardDbId)
    if (!conn?.helloReceived || conn.ws.readyState !== conn.ws.OPEN) return false
    conn.ws.send(JSON.stringify(msg))
    return true
  }

  /** Has the board's bridge call its Board Manager (the backend never reaches the board's network
   *  itself): its answer, or why there is none (bridges before bm.request ignore it: a timeout). */
  request(boardDbId: string, req: BmRequest, timeoutMs: number): Promise<BmResponse | NoAnswer> {
    const started = performance.now()
    const took = (outcome: 'ok' | 'error' | NoAnswer) =>
      bmRequestDuration.record((performance.now() - started) / 1000, { 'bm.op': req.op, outcome })
    return this.ask(
      boardDbId,
      'bm.request',
      req,
      timeoutMs,
      a => (a.kind === 'bm.response' ? a.data : null),
      res => took(typeof res === 'string' ? res : res.error ? 'error' : 'ok'),
    )
  }

  /** Has the board's bridge calibrate its cameras: its answer, or why there is none as for request
   *  (bridges below level 3 ignore it: ask only those at 3 or above). */
  vision(boardDbId: string, req: VisionRequest, timeoutMs: number): Promise<VisionResponse | NoAnswer> {
    return this.ask(boardDbId, 'vision.request', req, timeoutMs, a => (a.kind === 'vision.response' ? a.data : null))
  }

  /** Has the board's bridge send a player's local webhook on its own network: its result, or why there is none as for request (level 6 and above). */
  webhook(boardDbId: string, req: WebhookSend, timeoutMs: number): Promise<WebhookResult | NoAnswer> {
    return this.ask(boardDbId, 'webhook.send', req, timeoutMs, a => (a.kind === 'webhook.result' ? a.data : null))
  }

  /** Has the board's bridge switch its source: its answer, or why there is none as for request (level 3 and above). */
  switchSource(boardDbId: string, source: 'board-manager' | 'cameras', timeoutMs: number): Promise<SourceResult | NoAnswer> {
    return this.ask(boardDbId, 'bridge.source', { source }, timeoutMs, a => (a.kind === 'bridge.source.result' ? a.data : null))
  }

  /** Sends `kind` with a new id and waits for the answer carrying it; `pick` takes its data from
   *  the answer of the right kind (another kind settles it as a timeout). `done` hears how it went. */
  private ask<T>(
    boardDbId: string,
    kind: string,
    data: object,
    timeoutMs: number,
    pick: (answer: Answer) => T | null,
    done: (res: T | NoAnswer) => void = () => {},
  ): Promise<T | NoAnswer> {
    const conn = this.byBoard.get(boardDbId)
    const id = randomUUID()
    if (!conn || !this.send(boardDbId, { kind, data: { id, ...data } })) {
      done('offline')
      return Promise.resolve('offline')
    }
    return new Promise(resolve => {
      const settle = (answer: Answer | NoAnswer) => {
        clearTimeout(timer)
        this.pending.delete(id)
        const res = typeof answer === 'string' ? answer : (pick(answer) ?? 'timeout')
        done(res)
        resolve(res)
      }
      const timer = setTimeout(() => settle('timeout'), timeoutMs)
      this.pending.set(id, { conn, settle })
    })
  }

  /** A bridge's answer (bm.response, vision.response, bridge.source.result): settles the request
   *  it answers, if that bridge was asked. */
  respond(conn: BridgeConn, answer: Answer): void {
    const p = this.pending.get(answer.data.id)
    if (p?.conn === conn) p.settle(answer)
  }

  recordEvent(boardDbId: string, ev: BoardEvent): void {
    const { at, kind, data } = ev
    // Data that doesn't match the feed's schema (a malformed dart) is left out too
    const parsed = FeedEventDataSchema.safeParse(data)
    if (!isFeedKind(kind) || !parsed.success) return
    const feed = this.feeds.get(boardDbId) ?? []
    feed.push({ at, kind, data: parsed.data })
    if (feed.length > FEED_LIMIT) feed.splice(0, feed.length - FEED_LIMIT)
    this.feeds.set(boardDbId, feed)
  }

  recentEvents(boardDbId: string): FeedEvent[] {
    return this.feeds.get(boardDbId) ?? []
  }
}

export const bridgeConnections = new BridgeConnections()
