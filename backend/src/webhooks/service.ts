// Fires players' webhooks as their games change (spec: Events, Remote delivery). Derives events from
// snapshot pushes and the board's takeout, matches them against the webhooks of the game's players
// and board owners, and delivers within the limits. Never throws into the engine's push path.
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { firingWebhooks, recordDelivery, type WebhookRow } from '../db/webhooks.js'
import type { Warn } from '../log.js'
import type { Snapshot } from '../schema/game-ws.js'
import { gameTitle } from '../shared/gameNames.js'
import type { WebhookEvent } from '../shared/webhooks/events.js'
import { matches } from '../shared/webhooks/rules.js'
import type { Envelope } from '../shared/webhooks/template.js'
import { eventsFor } from './events.js'
import type { OutgoingRequest, Outcome } from './remote.js'
import { sendLocal, type LocalBridges } from './local.js'
import { buildRequest, redact, type RequestSpec } from './request.js'

export const LIMITS = {
  perUserPerMinute: 60,
  globalPerMinute: 600,
  inFlightPerUser: 4,
  inFlightGlobal: 32,
  /** Fires waiting for an in-flight slot, per player. */
  queuedPerUser: 16,
  /** The waits before each retry. */
  backoffMs: [1000, 4000],
} as const

type SessionLike = {
  seats: { userId: string | null; boardId: string | null; boardName: string | null }[]
  boardId: string | null
  boardOwners: Map<string, string>
}

export type WebhooksDeps = {
  db: Kysely<Database>
  /** webhooks.enabled for the webhook's owner, checked on every fire. */
  enabled: (userId: string) => Promise<boolean>
  getSession: (sessionId: string) => SessionLike | undefined
  getSnapshot: (sessionId: string) => Snapshot | undefined
  sessionOnBoard: (boardId: string) => string | null
  sendRemote: (req: OutgoingRequest) => Promise<Outcome>
  /** The boards' bridges, for local webhooks. */
  local: LocalBridges
  now: () => number
  sleep: (ms: number) => Promise<void>
  warn: Warn
}

/** What a delivery needs of a webhook: its request, retries and where it's sent from. */
type Deliverable = RequestSpec & Pick<WebhookRow, 'retries' | 'target' | 'board_id'>

export type TestResult = Pick<Outcome, 'ok' | 'status' | 'durationMs' | 'error' | 'excerpt'>

/** A sliding one-minute count of fires. */
class MinuteWindow {
  private times: number[] = []
  constructor(private readonly max: number) {}
  take(now: number): boolean {
    this.times = this.times.filter(t => now - t < 60_000)
    if (this.times.length >= this.max) return false
    this.times.push(now)
    return true
  }
}

/** What an event is sent as to one webhook's owner (spec: Payload). */
export function envelopeOf(o: {
  sessionId: string
  snap: Snapshot
  session: SessionLike
  board: string | null
  event: WebhookEvent
  ownerId: string
  /** The owner chose to send other players' names; off, every other seat goes as "Seat N". */
  othersNames: boolean
  now: number
}): Envelope {
  const { snap, session, board, event: e } = o
  const nameOf = (seat: number): string =>
    o.othersNames || session.seats[seat]?.userId === o.ownerId ? (snap.players[seat]?.name ?? '') : `Seat ${seat + 1}`
  // The events that list every seat (they come in seat order) follow the same rule
  const data: WebhookEvent['data'] =
    e.kind === 'game.started'
      ? { players: e.data.players.map((_, seat) => nameOf(seat)) }
      : e.kind === 'game.finished'
        ? { winner: e.seat === null ? null : nameOf(e.seat), places: e.data.places.map((p, seat) => ({ ...p, name: nameOf(seat) })) }
        : e.data
  return {
    event: e.kind,
    timestamp: new Date(o.now).toISOString(),
    game: { id: o.sessionId, mode: snap.gameId, modeName: gameTitle(snap.gameId) },
    board: board === null ? null : { id: board, name: session.seats.find(s => s.boardId === board)?.boardName ?? '' },
    player: e.seat === null ? null : { seat: e.seat + 1, name: nameOf(e.seat), isYou: session.seats[e.seat]?.userId === o.ownerId },
    data,
  }
}

export class WebhooksService {
  private last = new Map<string, Snapshot>()
  private fired = new Map<string, number>()
  private perUser = new Map<string, MinuteWindow>()
  private global = new MinuteWindow(LIMITS.globalPerMinute)
  private inFlight = new Map<string, number>()
  private inFlightTotal = 0
  private queued = new Map<string, (() => void)[]>()

  constructor(private readonly deps: WebhooksDeps) {}

  async onPush(sessionId: string): Promise<void> {
    const after = this.deps.getSnapshot(sessionId)
    if (!after) return
    const before = this.last.get(sessionId) ?? null
    if (after.status === 'active') this.last.set(sessionId, after)
    else this.last.delete(sessionId)
    const events = eventsFor(before, after)
    if (events.length > 0) await this.fire(sessionId, after, events)
  }

  async onBoardEvent(boardId: string, kind: string): Promise<void> {
    if (kind !== 'takeout.started' && kind !== 'takeout.finished') return
    const sessionId = this.deps.sessionOnBoard(boardId)
    const snap = sessionId === null ? undefined : this.deps.getSnapshot(sessionId)
    if (!sessionId || !snap || snap.status !== 'active') return
    const game: { currentPlayer: number } = snap.game
    await this.fire(sessionId, snap, [{ kind, seat: game.currentPlayer, data: {} }])
  }

  onForgotten(sessionId: string): void {
    this.last.delete(sessionId)
  }

  private async fire(sessionId: string, snap: Snapshot, events: WebhookEvent[]): Promise<void> {
    const session = this.deps.getSession(sessionId)
    if (!session) return
    const boardOf = (seat: number | null): string | null => (seat === null ? null : session.seats[seat]?.boardId) ?? session.boardId
    // Only the game's own players and the owners of its boards: nobody else hears of it
    const people = [...new Set([...session.seats.flatMap(s => (s.userId ? [s.userId] : [])), ...session.boardOwners.values()])]
    const rows = await firingWebhooks(this.deps.db, people, [...new Set(events.map(e => e.kind))])
    const flags = new Map<string, Promise<boolean>>()
    for (const row of rows) {
      let on = flags.get(row.user_id)
      if (!on) flags.set(row.user_id, (on = this.deps.enabled(row.user_id)))
      if (!(await on)) continue
      for (const e of events) {
        const board = boardOf(e.seat)
        const onMyBoard =
          e.seat === null
            ? [...session.boardOwners.values()].includes(row.user_id)
            : board !== null && session.boardOwners.get(board) === row.user_id
        const ctx = { mode: snap.gameId, mine: (seat: number) => session.seats[seat]?.userId === row.user_id, onMyBoard }
        if (!matches(row, e, ctx)) continue
        this.schedule(
          row,
          envelopeOf({
            sessionId,
            snap,
            session,
            board,
            event: e,
            ownerId: row.user_id,
            othersNames: row.others_names,
            now: this.deps.now(),
          }),
        )
      }
    }
  }

  /** Starts a delivery within the cooldown and the limits: over the in-flight limits it waits its
   *  turn, over a minute's fires (or a full queue) it is logged and dropped. */
  private schedule(row: WebhookRow, env: Envelope): void {
    const now = this.deps.now()
    const last = this.fired.get(row.id)
    if (last !== undefined && now - last < row.cooldown_s * 1000) return
    this.fired.set(row.id, now)
    let window = this.perUser.get(row.user_id)
    if (!window) this.perUser.set(row.user_id, (window = new MinuteWindow(LIMITS.perUserPerMinute)))
    const queue = this.queued.get(row.user_id) ?? []
    if (queue.length >= LIMITS.queuedPerUser || !window.take(now) || !this.global.take(now)) {
      // The server's own limits: logged, but no failure of the endpoint's
      void this.log(
        row,
        env.event,
        {
          ok: false,
          status: null,
          durationMs: 0,
          error: 'Rate limited: too many fires',
          excerpt: null,
          retryable: false,
        },
        false,
      )
      return
    }
    queue.push(() => this.start(row, env))
    this.queued.set(row.user_id, queue)
    this.pump()
  }

  private busy(userId: string): boolean {
    return (this.inFlight.get(userId) ?? 0) >= LIMITS.inFlightPerUser || this.inFlightTotal >= LIMITS.inFlightGlobal
  }

  /** Starts what waits, as far as the in-flight limits let it. */
  private pump(): void {
    for (const [userId, queue] of this.queued) {
      while (queue.length > 0 && !this.busy(userId)) queue.shift()?.()
      if (queue.length === 0) this.queued.delete(userId)
    }
  }

  private start(row: WebhookRow, env: Envelope): void {
    this.inFlight.set(row.user_id, (this.inFlight.get(row.user_id) ?? 0) + 1)
    this.inFlightTotal++
    void this.deliver(row, env)
      .then(o => this.log(row, env.event, o, true))
      .catch((err: unknown) => this.deps.warn('webhook delivery failed', { webhookId: row.id, err }))
      .finally(() => {
        this.inFlight.set(row.user_id, (this.inFlight.get(row.user_id) ?? 1) - 1)
        this.inFlightTotal--
        this.pump()
      })
  }

  /** Sends from the server or the board's bridge, with the webhook's retries; the last try's outcome. */
  async deliver(w: Deliverable, env: Envelope): Promise<Outcome> {
    const req = buildRequest(w, env, this.deps.now())
    if ('error' in req) return { ok: false, status: null, durationMs: 0, error: req.error, excerpt: null, retryable: false }
    // The bridge makes its own one retry
    if (w.target === 'local') return sendLocal(this.deps.local, w.board_id, req, w.retries > 0)
    let outcome = await this.deps.sendRemote(req)
    for (let i = 0; i < w.retries && !outcome.ok && outcome.retryable; i++) {
      await this.deps.sleep(LIMITS.backoffMs[i] ?? LIMITS.backoffMs[LIMITS.backoffMs.length - 1])
      outcome = await this.deps.sendRemote(req)
    }
    return outcome
  }

  /** A sample event through the real path (Send test); logged when the webhook is saved. */
  async test(w: Deliverable & { id: string | null }, env: Envelope): Promise<TestResult> {
    const o = await this.deliver({ ...w, retries: 0 }, env)
    const shown = { ok: o.ok, status: o.status, durationMs: o.durationMs, error: redact(o.error, w), excerpt: redact(o.excerpt, w) }
    if (w.id) await recordDelivery(this.deps.db, w.id, { ...shown, event: env.event, test: true, counts: false, via: w.target })
    return shown
  }

  private async log(row: WebhookRow, event: string, o: Outcome, counts: boolean): Promise<void> {
    try {
      const paused = await recordDelivery(this.deps.db, row.id, {
        event,
        test: false,
        counts,
        via: row.target,
        ok: o.ok,
        status: o.status,
        durationMs: o.durationMs,
        error: redact(o.error, row),
        excerpt: redact(o.excerpt, row),
      })
      if (paused) this.deps.warn('webhook paused after failures', { webhookId: row.id })
    } catch (err) {
      this.deps.warn('webhook delivery log failed', { webhookId: row.id, err })
    }
  }
}
