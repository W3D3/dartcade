import { log, type Warn } from '../log.js'
import type { NoticeMessage } from '../schema/game-ws.js'
import { ulid } from 'ulid'
import { games } from '../games/index.js'
import { applyInput, awaitsFinish, isManualReset, overflowsVisit, takeoutFinishes, takeoutWins, type GameInput } from './apply.js'
import type { GameConfig, RankedGame, Session, Player, Seat, FinishedSeat, UserAction, Snapshot } from './types.js'
import { parseBoardEvent, readBoardStatus } from './boardEvent.js'
import { authorizeAction, currentSeat, hasHost, mayCorrect } from './access.js'
import { newSeed, seededRng } from './rng.js'
import { StoredConfigSchema, dartRows, newSession, replay, resolveInputWork, results } from './replay.js'
import type { Kysely } from 'kysely'
import { KeyedQueue } from '../util/keyedQueue.js'
import { ActiveSessionError, BoardBusyError, InvalidConfigError, UnknownGameError } from './errors.js'
import type { Database } from '../db/schema.js'
import { getAvatars, type Avatar } from '../db/users.js'
import * as queries from '../db/queries.js'
import type { NewGameDart, NewGameSession, NewSessionEvent, StoredGameSession, StoredSessionEvent } from '../db/queries.js'
import { createBotScheduler, type BotScheduler } from '../bots/scheduler.js'
import { restartVisit } from './rankedClock.js'
import { RankedTimers } from './rankedTimers.js'
import { rankedState } from './rankedState.js'
import type { RankedOutcome } from '../db/ranked.js'
import type { SystemAction } from './systemInput.js'
import { seatPresent } from '../shared/seatPresence.js'

type PushFn = (sessionId: string) => void

export type Notice = NoticeMessage
export type NotifyFn = (sessionId: string, userIds: string[], notice: Notice) => void

export type ActionResult = { ok: true } | { ok: false; code: 'forbidden' }

/** Board events that would end or add to the visit that wins the game (see awaitsFinish); its takeout.finished ends it (takeoutFinishes). */
const HELD = new Set(['visit.opened', 'dart.detected', 'takeout.finished', 'visit.cleared'])
/** Board events that end a visit: dropped when they're stale (dartsLeftOnBoard), held when they'd decide the game (takeoutWins, takeoutHeld). */
const TAKEOUTS = new Set(['takeout.finished', 'visit.cleared'])

/** A game ended: the lobby it came from resets and logs it (see LobbyService.onGameEnded). */
export type GameEnded = {
  sessionId: string
  lobbyId: string | null
  gameId: string
  status: 'finished' | 'aborted'
  abortedByUserId: string | null
  /** Seat results in seat order; empty when aborted. */
  results: { name: string; placement: number; forfeited: boolean }[]
  /** Played in teams (some team has more than one seat): every seat placed 1st won. */
  teamGame: boolean
  /** Every account seated (owner and every seat's controller): who to push /ws/me to. */
  userIds: string[]
  /** The boards the seats play on (the big screen shows the result there). */
  boardIds: string[]
  /** The tournament match the game was played for, or null. */
  tournamentMatchId: string | null
}
export type EndedFn = (e: GameEnded) => void | Promise<void>

/** A service that acts on every game's end (the lobbies, the ranked queue); index.ts calls each one, independently. */
export interface GameEndedConsumer {
  onGameEnded(e: GameEnded): Promise<void>
}

/** How long a won game stays after it ends, so late watchers still get its final snapshot. */
const KEEP_FINISHED_MS = 10 * 60_000

export type EngineOptions = {
  /** How long a won game stays after it ends (default KEEP_FINISHED_MS). */
  keepFinishedMs?: number
  /** A game is gone from the engine (aborted, or a won game's keepFinishedMs passed). */
  forgotten?: (sessionId: string) => void
  /** A seat's controller pressed Next player on this board: its darts are out, so it may be reset. */
  nextPlayer?: (boardId: string) => void
  /** Who has the game open right now (a ranked game's disconnect timer). */
  connectedUsers?: (sessionId: string) => ReadonlySet<string>
  /** Whether the board's bridge is online (a board-only player is present with the browser closed). */
  isBoardOnline?: (boardId: string) => boolean
}

/** A game started: who to push /ws/me to (see LobbyService.onGameStarted). */
export type GameStarted = { sessionId: string; userIds: string[] }
export type StartedFn = (e: GameStarted) => void | Promise<void>

/**
 * Who is looking: the viewer's own seats, who has the game open (and since when not),
 * which boards are online.
 */
export type SnapshotView = {
  viewerUserId: string | null
  connectedUserIds: ReadonlySet<string>
  /** When the user's last socket of the game closed; null if open or never opened. */
  disconnectedAt: (userId: string) => Date | null
  isBoardOnline: (boardId: string) => boolean
  /** Friends watching the game (Watch). */
  spectators: number
}

const NO_AVATAR: Avatar = { kind: 'none' }
const NO_VIEWER: SnapshotView = {
  viewerUserId: null,
  connectedUserIds: new Set(),
  disconnectedAt: () => null,
  isBoardOnline: () => false,
  spectators: 0,
}

// Where an input came from: the bridge event it was, and the board it was thrown on
type Origin = { bridgeEventId: string | null; boardId: string | null }

export interface EngineStore {
  insertSession(data: NewGameSession): Promise<void>
  getActiveSessions(): Promise<StoredGameSession[]>
  getSessionEvents(sessionId: string): Promise<StoredSessionEvent[]>
  appendEvent(event: NewSessionEvent): Promise<void>
  insertDarts(rows: NewGameDart[]): Promise<void>
  deleteDarts(sessionId: string, visit: number): Promise<void>
  finishSession(id: string, finishedAt: Date, results: FinishedSeat[]): Promise<void>
  abortSession(id: string, finishedAt: Date, abortedByUserId: string | null): Promise<void>
  /** The profile pictures of these accounts, for the seats of the snapshot. */
  getAvatars(userIds: string[]): Promise<Map<string, Avatar>>
  /** The owners of these boards, by board id. */
  getBoardOwners(boardIds: string[]): Promise<Map<string, string>>
}

export function createEngineStore(db: Kysely<Database>): EngineStore {
  return {
    insertSession: d => queries.insertGameSession(db, d),
    getActiveSessions: () => queries.getActiveGameSessions(db),
    getSessionEvents: id => queries.getSessionEvents(db, id),
    appendEvent: e => queries.appendSessionEvent(db, e),
    insertDarts: rows => queries.insertGameDarts(db, rows),
    deleteDarts: (id, visit) => queries.deleteGameDarts(db, id, visit),
    finishSession: (id, at, r) => queries.finishGameSession(db, id, at, r),
    abortSession: (id, at, by) => queries.abortGameSession(db, id, at, by),
    getAvatars: ids => getAvatars(db, ids),
    getBoardOwners: ids => queries.getBoardOwners(db, ids),
  }
}

export type NewSessionSpec = {
  ownerUserId: string
  gameId: string
  config: GameConfig
  seats: Seat[]
  /** A lobby game: its lobby and that lobby's name (for the match header). */
  lobbyId?: string | null
  lobbyName?: string | null
  /** Started by the ranked queue; stored with the session, in one transaction. */
  ranked?: RankedGame
  /**
   * Played for this tournament match. The owner and controllers (an organizer running several
   * matches from one account) are not held to one game; the seats' own accounts and boards are.
   */
  tournamentMatchId?: string | null
}

const distinct = <T>(xs: (T | null)[]): T[] => [...new Set(xs.filter((x): x is T => x !== null))]
const seatBoards = (s: Session): string[] => distinct(s.seats.map(x => x.boardId))
const controllers = (s: Pick<Session, 'seats'>): string[] => distinct(s.seats.map(x => x.controllerUserId))
// Every account seated: the owner and every seat's controller (a member always controls their
// own seat; only a guest's controller differs from them, and a guest has no account).
const seatedUserIds = (s: Pick<Session, 'ownerUserId' | 'seats'>): string[] => distinct([s.ownerUserId, ...controllers(s)])
// The accounts a game holds to it (one running game each): in a tournament game only the seats'
// own players, so an organizer can run several of its matches at once
const claimedUserIds = (s: Pick<Session, 'ownerUserId' | 'seats' | 'tournamentMatchId'>): string[] =>
  s.tournamentMatchId === null ? seatedUserIds(s) : distinct(s.seats.map(x => x.userId))
// Some team has more than one seat (without teams every seat is its own team)
const isTeamGame = (s: Session): boolean => {
  const teamOf = s.module.teamsOf?.(s.committedState) ?? []
  return new Set(teamOf).size < teamOf.length
}
const storedSeatedUserIds = (row: Pick<StoredGameSession, 'owner_user_id' | 'players'>): string[] =>
  distinct([row.owner_user_id, ...row.players.map(p => p.controller_user_id)])
// A stored game that couldn't be brought back ended aborted, by nobody, without results
const storedAborted = (row: StoredGameSession): GameEnded => ({
  sessionId: row.id,
  lobbyId: row.lobby_id,
  gameId: row.game_id,
  status: 'aborted',
  abortedByUserId: null,
  results: [],
  teamGame: false,
  userIds: storedSeatedUserIds(row),
  boardIds: [],
  tournamentMatchId: row.tournament_match_id,
})

/** The seats as one viewer sees them: boards online, which seats the game waits for and since when. */
function seatViews(session: Session, view: SnapshotView) {
  return session.seats.map((s, i) => {
    const boardOnline = s.boardId !== null && view.isBoardOnline(s.boardId)
    const present = seatPresent({ bot: s.bot !== null, boardOnline, screenOpen: view.connectedUserIds.has(s.controllerUserId) })
    return {
      controllerUserId: s.controllerUserId,
      userId: s.userId,
      avatar: (s.userId === null ? undefined : session.avatars.get(s.userId)) ?? NO_AVATAR,
      boardId: s.boardId,
      boardName: s.boardName,
      boardOnline,
      present,
      // Only a seat the game waits for has a time: since its controller closed the game
      disconnectedAt: present ? null : (view.disconnectedAt(s.controllerUserId)?.toISOString() ?? null),
      forfeited: session.forfeited.includes(i),
      bot: s.bot && { level: s.bot.level },
    }
  })
}

export class SessionEngine {
  private byBoard: Map<string, Session> = new Map()
  private warnedUnreadable = new WeakSet<Session>()
  private byId: Map<string, Session> = new Map()
  private byUser: Map<string, Session> = new Map()
  // Running lobby games, by lobby
  private readonly byLobby = new Map<string, Session>()
  // Won games waiting to be forgotten
  private readonly evictions = new Map<string, ReturnType<typeof setTimeout>>()
  // Inputs of one session are logged and applied strictly one after another, so the
  // log's order is the order they were applied in
  private readonly queues = new KeyedQueue()

  private bots: BotScheduler | undefined

  // What a finished ranked game did to each player, by game and user id (from the ratings recording)
  private readonly rankedOutcomes = new Map<string, Map<string, RankedOutcome>>()

  // The ranked clock and disconnect timers; they turn time passing into logged system inputs
  private readonly timers = new RankedTimers({
    fire: (id, action) => this.systemInput(id, action),
    connected: id => this.opts.connectedUsers?.(id) ?? new Set(),
    boardOnline: id => this.opts.isBoardOnline?.(id) ?? false,
    warn: (message, details) => this.warn(message, details),
  })

  /** The account changed their picture: the game they play shows the new one. */
  async avatarChanged(userId: string): Promise<void> {
    const session = this.byUser.get(userId)
    if (!session) return
    for (const [id, avatar] of await this.store.getAvatars([userId])) session.avatars.set(id, avatar)
    this.push(session.id)
  }

  constructor(
    private readonly store: EngineStore,
    private readonly pushRaw: PushFn,
    private readonly warn: Warn = () => undefined,
    private readonly notify: NotifyFn = () => undefined,
    private readonly ended: EndedFn = () => undefined,
    private readonly started: StartedFn = () => undefined,
    private readonly opts: EngineOptions = {},
  ) {}

  // Pushes the snapshot, then lets any bot whose turn it now is schedule its next move. A
  // getter, not eager construction in the constructor, so createBotScheduler (which takes
  // `this`) only ever sees a fully-constructed engine.
  private get botScheduler(): BotScheduler {
    this.bots ??= createBotScheduler(this, this.warn)
    return this.bots
  }

  private push(sessionId: string): void {
    this.pushRaw(sessionId)
    const session = this.byId.get(sessionId)
    if (session) this.botScheduler.onChange(session)
  }

  async create(
    ownerUserId: string,
    boardId: string | null,
    gameId: string,
    config: GameConfig,
    players: Player[],
    boardName: string | null = null,
  ): Promise<{ sessionId: string }> {
    // A local game: the owner throws for everyone, on one board; only the owner's seat is an account
    const seats = players.map((p, i): Seat => ({
      name: p.name,
      userId: i === 0 ? ownerUserId : null,
      controllerUserId: ownerUserId,
      boardId,
      boardName,
      bot: null,
    }))
    return this.start({ ownerUserId, gameId, config, seats }, boardId)
  }

  async createWithSeats(spec: NewSessionSpec): Promise<{ sessionId: string }> {
    return this.start(spec, null)
  }

  private async start(spec: NewSessionSpec, sessionBoardId: string | null): Promise<{ sessionId: string }> {
    const mod = games[spec.gameId]
    if (!mod) throw new UnknownGameError(spec.gameId)
    this.assertFree(spec)
    const players = spec.seats.map(s => ({ name: s.name }))
    const invalid = mod.validate?.(spec.config, players)
    if (invalid) throw new InvalidConfigError(invalid)

    const sessionId = ulid()
    const seed = newSeed()
    // What's stored is what restarts and history replay, so they never prepare it again
    const config = mod.prepareConfig ? await mod.prepareConfig(spec.config, seededRng(seed ^ 0x9e3779b9)) : spec.config
    // Another create may have claimed a player or board while that ran
    const avatars = await this.store.getAvatars(distinct(spec.seats.map(s => s.userId)))
    const boardOwners = await this.store.getBoardOwners(distinct(spec.seats.map(s => s.boardId)))
    this.assertFree(spec)
    const { seats } = spec
    const lobbyId = spec.lobbyId ?? null
    const session = newSession({
      id: sessionId,
      ownerUserId: spec.ownerUserId,
      boardId: sessionBoardId,
      module: mod,
      config,
      seats,
      seed,
      createdAt: new Date(),
      lobbyId,
      lobbyName: spec.lobbyName ?? null,
      avatars,
      boardOwners,
      ranked: spec.ranked,
      tournamentMatchId: spec.tournamentMatchId,
    })
    // Claim the players and boards before the next await, so a second create running
    // at the same time sees them taken; give them back if the session can't be stored
    this.index(session)
    try {
      await this.store.insertSession({
        id: sessionId,
        owner_user_id: spec.ownerUserId,
        board_db_id: sessionBoardId,
        game_id: spec.gameId,
        game_version: mod.version,
        rng_seed: seed,
        config,
        lobby_id: lobbyId,
        ranked: spec.ranked,
        tournament_match_id: spec.tournamentMatchId ?? null,
        players: seats.map(s => ({
          name: s.name,
          user_id: s.userId,
          controller_user_id: s.controllerUserId,
          board_db_id: s.boardId,
          bot_level: s.bot?.level ?? null,
          bot_speed: s.bot?.speed ?? null,
        })),
      })
    } catch (err) {
      this.release(session)
      this.forget(session)
      throw err
    }
    this.timers.sync(session)
    await this.notifyStarted({ sessionId, userIds: seatedUserIds(session) })
    // No watcher is subscribed yet (pushRaw is then a no-op), but a bot seated first needs
    // this to get its first turn scheduled — the scheduler only ever runs from push.
    this.push(sessionId)
    return { sessionId }
  }

  /** Throws if a player or board of the new game is in a running one. */
  private assertFree(spec: NewSessionSpec): void {
    for (const userId of claimedUserIds({ ...spec, tournamentMatchId: spec.tournamentMatchId ?? null })) {
      const running = this.byUser.get(userId)
      if (running) throw new ActiveSessionError('active session already exists for user', running.id, userId)
    }
    for (const boardId of distinct(spec.seats.map(s => s.boardId))) {
      if (this.byBoard.has(boardId)) throw new BoardBusyError(boardId)
    }
  }

  private index(session: Session): void {
    for (const b of seatBoards(session)) this.byBoard.set(b, session)
    for (const u of claimedUserIds(session)) this.byUser.set(u, session)
    if (session.lobbyId !== null) this.byLobby.set(session.lobbyId, session)
    this.byId.set(session.id, session)
  }

  private enqueue<T>(sessionId: string, task: () => Promise<T>): Promise<T> {
    return this.queues.run(sessionId, task)
  }

  async onBridgeEvent(boardId: string, kind: string, data: unknown, bridgeEventId: string | null = null): Promise<void> {
    const session = this.byBoard.get(boardId)
    if (!session) {
      if (HELD.has(kind)) log.info({ boardId, kind, bridgeEventId }, 'board event dropped: no game on the board')
      return
    }
    const event = parseBoardEvent(kind, data)
    if (!event && (kind === 'dart.detected' || kind === 'dart.corrected')) {
      // Once per game: a board whose darts don't match the schema sends hundreds a day
      if (!this.warnedUnreadable.has(session)) {
        this.warnedUnreadable.add(session)
        this.warn(`ignored ${kind} event: data does not match the bridge schema`, { boardId, sessionId: session.id, data })
      }
      if (kind === 'dart.detected') this.notifyBoard(session, boardId, { type: 'notice', code: 'unreadable_dart', boardId })
    }
    // board.status only feeds the status pill: kept per board, not logged
    let changed = false
    if (event?.kind === 'board.status') {
      session.boardStatus.set(boardId, readBoardStatus(event.data))
      changed = true
    } else if (event) {
      changed = await this.record(session, { source: 'board', event }, { kind, data }, { bridgeEventId, boardId })
    }
    // Dropped input (another board's turn, a game that's over) changes nothing to show
    if (changed) this.push(session.id)
  }

  /**
   * The server's own input (a ranked clock running out, a player away too long): logged with source
   * 'system' and applied through the session's queue like any other. The only way in; no gateway or
   * route passes one on, and the log reads 'system' rows with their own schema (systemInput.ts).
   */
  async systemInput(sessionId: string, action: SystemAction): Promise<void> {
    const session = this.byId.get(sessionId)
    if (!session) return
    const changed = await this.enqueue(session.id, () =>
      this.apply(session, { source: 'system', action }, { kind: action.type, data: action }, { bridgeEventId: null, boardId: null }),
    )
    if (changed) this.push(session.id)
  }

  /** A board's bridge connected or dropped: its game shows the new board state. */
  onBoardPresence(boardId: string): void {
    const session = this.byBoard.get(boardId)
    if (!session) return
    this.timers.sync(session)
    this.push(session.id)
  }

  /** The ratings of a finished ranked game were recorded: its final snapshot shows what they did to each player. */
  setRankedOutcomes(sessionId: string, outcomes: RankedOutcome[]): void {
    this.rankedOutcomes.set(sessionId, new Map(outcomes.map(o => [o.userId, o])))
  }

  /** A player opened or left the game's screen: a ranked game starts or stops waiting for them. */
  onPresenceChange(sessionId: string): void {
    const session = this.byId.get(sessionId)
    if (session) this.timers.sync(session)
  }

  async onUserAction(sessionId: string, userId: string, action: UserAction): Promise<ActionResult> {
    const session = this.byId.get(sessionId)
    if (!session) return { ok: true }
    const { result, changed } = await this.enqueue(session.id, async () => {
      // Decided inside the queue: whose turn it is can change with every input.
      // A game that's over takes no input anyway (apply drops it).
      const allowed = session.status === 'active' ? authorizeAction(session, userId, action) : action
      if (!allowed) return { result: { ok: false, code: 'forbidden' } satisfies ActionResult, changed: false }
      const seatBoard = session.seats[currentSeat(session)].boardId
      const applied = await this.apply(
        session,
        { source: 'user', action: allowed },
        { kind: allowed.type, data: allowed },
        { bridgeEventId: null, boardId: null },
      )
      // The takeout is committed; the board's reset reaches the differ as a manual reset, which passes no turn
      if (applied && allowed.type === 'takeout' && seatBoard !== null) this.opts.nextPlayer?.(seatBoard)
      return { result: { ok: true } satisfies ActionResult, changed: applied }
    })
    // A refused or dropped action changes nothing: no snapshot for everyone
    if (changed) this.push(session.id)
    return result
  }

  private record(session: Session, input: GameInput, raw: { kind: string; data: unknown }, origin: Origin): Promise<boolean> {
    return this.enqueue(session.id, () => this.apply(session, input, raw, origin))
  }

  // Runs inside the session's queue. Logs the input (raw, as received), then applies it and
  // stores what it committed. A board event from a board whose seat isn't up is dropped
  // before it's logged. True when the input was applied (or a takeout held, see takeoutHeld).
  private async apply(session: Session, input: GameInput, raw: { kind: string; data: unknown }, origin: Origin): Promise<boolean> {
    if (session.status !== 'active') return this.dropped(session, input, origin, 'game over')
    if (origin.boardId !== null && session.seats[currentSeat(session)].boardId !== origin.boardId) {
      if (input.source === 'board' && input.event.kind === 'dart.detected') this.notifyNotYourTurn(session, origin.boardId)
      return this.dropped(session, input, origin, "not this board's turn")
    }
    // The visit that wins the game waits for Finish or its darts being pulled: the board can't add
    // to it or end it otherwise (dropped before it's logged, so logs from before this rule replay
    // as they were played). Only takeout.finished ends it: visit.cleared isn't the player's takeout
    const finishes = input.source === 'board' && input.event.kind === 'takeout.finished' && takeoutFinishes(session)
    if (input.source === 'board' && HELD.has(input.event.kind) && !finishes && (session.takeoutHeld || awaitsFinish(session)))
      return this.dropped(session, input, origin, 'visit waits for Finish')
    // Darts pulled after Next player ended their visit: the next visit goes on (dropped
    // unlogged too, so older logs, where this ended the next visit, replay as played)
    if (input.source === 'board' && TAKEOUTS.has(input.event.kind) && !isManualReset(input.event) && session.dartsLeftOnBoard) {
      session.dartsLeftOnBoard = false
      return this.dropped(session, input, origin, 'darts of a visit Next player ended')
    }
    // Pulling darts the game never took (thrown before it started) ends no visit: the first one goes on
    if (input.source === 'board' && TAKEOUTS.has(input.event.kind) && !isManualReset(input.event) && session.openVisitEvents.length === 0)
      return this.dropped(session, input, origin, 'no visit open')
    // The board's darts after a visit's third, or its new visit while one is open, are dropped
    // unlogged too (older logs replay as played)
    if (input.source === 'board' && overflowsVisit(session, input.event)) return this.dropped(session, input, origin, 'visit is full')
    // An early takeout (an undetected dart) would decide the game too: it waits for Finish and
    // freezes the visit (the board's next events belong to the next visit). True: the snapshot
    // now shows Finish pending.
    if (input.source === 'board' && TAKEOUTS.has(input.event.kind) && !isManualReset(input.event) && !finishes && takeoutWins(session)) {
      session.takeoutHeld = true
      return true
    }
    const at = new Date()
    await resolveInputWork(session, input, at)
    await this.logInput(session, input, raw, origin, at)
    const outcome = applyInput(session, input, at)
    // The held visit ends when it's committed, or once no darts are left in it (Undo, a resync)
    if (outcome.committed || session.openDarts.length === 0) session.takeoutHeld = false
    try {
      if (outcome.reopened !== undefined) await this.store.deleteDarts(session.id, outcome.reopened)
      if (outcome.committed) {
        const { visit, seat, darts } = outcome.committed
        log.info(
          { sessionId: session.id, boardId: origin.boardId, source: input.source, visit, seat, darts: darts.length },
          'visit committed',
        )
        await this.store.insertDarts(dartRows(session.id, outcome.committed))
      }
    } finally {
      // A won game ends even if its darts fail to save. finish() pushes the final snapshot
      // itself (before notifying), so the caller doesn't push it a second time
      if (outcome.won) await this.finish(session, at)
    }
    this.timers.sync(session)
    return !outcome.won
  }

  // A board event the game didn't take: logged so a dart that never scored can be traced. Always false.
  private dropped(session: Session, input: GameInput, origin: Origin, reason: string): false {
    if (input.source === 'board' && input.event.kind !== 'board.status')
      log.info(
        { sessionId: session.id, boardId: origin.boardId, kind: input.event.kind, bridgeEventId: origin.bridgeEventId, reason },
        'board event dropped',
      )
    return false
  }

  // Whoever throws at the board: the controllers of its seats
  private notifyBoard(session: Session, boardId: string, notice: Notice): void {
    this.notify(session.id, [...new Set(session.seats.filter(s => s.boardId === boardId).map(s => s.controllerUserId))], notice)
  }

  // A dart on a board whose seat isn't up: whoever throws at that board hears whose turn it is
  private notifyNotYourTurn(session: Session, boardId: string): void {
    const up = session.seats[currentSeat(session)]
    this.notifyBoard(session, boardId, {
      type: 'notice',
      code: 'not_your_turn',
      boardId,
      throwerName: up.name,
      // a board whose name is gone (deleted) is still a board, not hand entry
      throwerBoard: up.boardId === null ? null : (up.boardName ?? 'Board'),
    })
  }

  // Appends the input, as received, to the session's log
  private async logInput(
    session: Session,
    input: GameInput,
    raw: { kind: string; data: unknown },
    origin: Origin,
    at: Date,
  ): Promise<void> {
    await this.store.appendEvent({
      session_id: session.id,
      seq: session.nextSeq,
      source: input.source,
      kind: raw.kind,
      data: raw.data,
      bridge_event_id: origin.bridgeEventId,
      board_db_id: origin.boardId,
      created_at: at,
    })
    session.nextSeq++
  }

  /** The game-end listener must not undo the end: whatever it throws (or rejects with) is logged, never passed on. */
  private async notifyEnded(e: GameEnded): Promise<void> {
    try {
      await this.ended(e)
    } catch (err) {
      this.warn('game-end listener failed', { sessionId: e.sessionId, err })
    }
  }

  /** Same contract as notifyEnded, for the game-start listener. */
  private async notifyStarted(e: GameStarted): Promise<void> {
    try {
      await this.started(e)
    } catch (err) {
      this.warn('game-start listener failed', { sessionId: e.sessionId, err })
    }
  }

  private endedOf(session: Session, status: GameEnded['status'], abortedByUserId: string | null, seatResults: FinishedSeat[]): GameEnded {
    return {
      sessionId: session.id,
      lobbyId: session.lobbyId,
      gameId: session.module.id,
      status,
      abortedByUserId,
      results: seatResults.map((r, i) => ({ name: session.players[i].name, placement: r.placement, forfeited: r.forfeited })),
      teamGame: isTeamGame(session),
      userIds: seatedUserIds(session),
      boardIds: seatBoards(session),
      tournamentMatchId: session.tournamentMatchId,
    }
  }

  private async finish(session: Session, at: Date): Promise<void> {
    session.status = 'finished'
    const seatResults = results(session)
    // Released even if saving the result fails: its players and boards mustn't stay stuck in a
    // game nobody can play (a restart replays the log and saves the result then)
    try {
      await this.store.finishSession(session.id, at, seatResults)
    } finally {
      this.release(session)
      this.scheduleEviction(session)
    }
    const ended = this.endedOf(session, 'finished', null, seatResults)
    // Everyone still watching sees the game end before the game-end listeners run (the
    // lobby reset, the /ws/me pushes) — same as deleteSession, below. A ranked game is
    // recorded first: its result screen reads the rating change in the final snapshot.
    if (session.ranked) {
      await this.notifyEnded(ended)
      this.push(session.id)
      return
    }
    this.push(session.id)
    await this.notifyEnded(ended)
  }

  async rebuild(): Promise<void> {
    for (const row of await this.store.getActiveSessions()) {
      try {
        await this.rebuildOne(row)
      } catch (err) {
        // One session that can't be replayed (a bad log, a store error, a game module
        // throwing) must not keep the rest from coming back or block the server from
        // starting. Abort it instead of leaving it 'active', where every restart would try
        // (and fail) to bring it back; its log stays untouched for later recovery.
        this.warn('failed to rebuild session, aborting it', { sessionId: row.id, err })
        try {
          await this.abortStored(row)
        } catch (abortErr) {
          this.warn('failed to abort an unrebuildable session', { sessionId: row.id, err: abortErr })
        }
      }
    }
  }

  // A stored game that can't be played on: aborted, and its players' lobby resets
  private async abortStored(row: StoredGameSession): Promise<void> {
    await this.store.abortSession(row.id, new Date(), null)
    await this.notifyEnded(storedAborted(row))
  }

  private async rebuildOne(row: StoredGameSession): Promise<void> {
    const mod = games[row.game_id]
    const config = StoredConfigSchema.safeParse(row.config)
    // Unknown game, no owner (account deleted) or unreadable setup: it can't be played on
    if (!mod || !row.owner_user_id || !config.success || row.players.length === 0) {
      await this.abortStored(row)
      return
    }
    const owner = row.owner_user_id
    // A missing controller (account deleted) falls back to the host, so the seat can still
    // be played; a local game's seats already carry the session's board.
    const seats = row.players.map((p): Seat => ({
      name: p.name,
      userId: p.user_id,
      controllerUserId: p.controller_user_id ?? owner,
      boardId: p.board_db_id,
      boardName: p.board_name,
      bot: p.bot_level === null || p.bot_speed === null ? null : { level: p.bot_level, speed: p.bot_speed },
    }))
    const avatars = await this.store.getAvatars(distinct(seats.map(s => s.userId)))
    const boardOwners = await this.store.getBoardOwners(distinct(seats.map(s => s.boardId)))
    const session = newSession({
      id: row.id,
      ownerUserId: owner,
      boardId: row.board_db_id,
      module: mod,
      config: config.data,
      seats,
      seed: row.rng_seed,
      createdAt: row.created_at,
      lobbyId: row.lobby_id,
      lobbyName: row.lobby_name,
      version: row.game_version,
      avatars,
      boardOwners,
      ranked: row.ranked ?? undefined,
      tournamentMatchId: row.tournament_match_id,
    })
    const events = await this.store.getSessionEvents(row.id)
    const { visits, won } = replay(session, events, this.warn)
    // Darts a crash kept from being stored; the ones already there are skipped
    await this.store.insertDarts(visits.flatMap(v => dartRows(row.id, v)))
    // The log ends in a win that wasn't saved: save it instead of resuming
    if (won) {
      session.status = 'finished'
      const seatResults = results(session)
      await this.store.finishSession(row.id, events.at(-1)?.created_at ?? new Date(), seatResults)
      await this.notifyEnded(this.endedOf(session, 'finished', null, seatResults))
      return
    }
    // The server being away is not the players' time: the visit in progress starts over, the
    // reserves stay as they were. (The one place the clock isn't derived from the log alone.)
    if (session.clock) restartVisit(session.clock, new Date())
    this.index(session)
    // Everyone counts as just disconnected: the grace period starts now
    this.timers.sync(session)
    // A bot seat up in a session rebuilt at startup would otherwise just sit there until a
    // human acts (the scheduler only ever runs from push) — an all-bot game would never
    // resume at all. Safe even if the module doesn't define botTarget: onChange no-ops when a
    // session's module isn't bot-capable.
    this.botScheduler.onChange(session)
  }

  getSnapshot(sessionId: string, view: SnapshotView = NO_VIEWER): Snapshot | undefined {
    const session = this.byId.get(sessionId)
    if (!session) return undefined
    const currentVisitDarts = session.openVisitEvents.flatMap(e => (e.kind === 'dart.detected' ? [e.data.dart] : []))
    const engineFields = { currentVisitDarts, totalDarts: session.totalDarts, totalVisits: session.totalVisits }
    const upBoard = session.seats[currentSeat(session)].boardId
    const common = {
      type: 'snapshot' as const,
      sessionId: session.id,
      boardId: session.boardId,
      lobbyId: session.lobbyId,
      lobbyName: session.lobbyName,
      players: session.players,
      status: session.status,
      // The places the server saves, so no screen re-ranks the seats itself
      results: session.status === 'finished' ? results(session).map(r => ({ placement: r.placement, forfeited: r.forfeited })) : null,
      finishPending: session.status === 'active' && ((session.takeoutHeld === true && takeoutWins(session)) || awaitsFinish(session)),
      voided: session.voided === true,
      ranked: rankedState(
        session,
        Date.now(),
        { connected: view.connectedUserIds, awayUntil: userId => this.timers.awayUntil(session.id, userId) },
        this.rankedOutcomes.get(session.id),
      ),
      canUndoVisit:
        session.status === 'active' && session.undoable.length > 0 && !session.openVisitEvents.some(e => e.kind === 'dart.detected'),
      ownerUserId: session.ownerUserId,
      hasHost: hasHost(session),
      scoreBased: session.module.scoreBased === true,
      seats: seatViews(session, view),
      spectators: view.spectators,
      mySeats: session.seats.flatMap((s, i) => (s.controllerUserId === view.viewerUserId ? [i] : [])),
      mayCorrect: session.status === 'active' && view.viewerUserId !== null && mayCorrect(session, view.viewerUserId),
      // The status pill follows the board of the seat that's up
      bmStatus: upBoard === null ? null : (session.boardStatus.get(upBoard) ?? null),
    }
    // The module's id tells which view (and snapshot shape) it produces. TypeScript can't pair a
    // module's id with its own view through the AnyGameModule union, so the cast states it; the
    // shape per game is checked by snapshot.contract.test.ts and checkSnapshot()
    const mod = session.module
    const game = { ...mod.view(session.currentState, session.players), ...engineFields }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- the id/view pairing, as above
    return { ...common, gameId: mod.id, game } as Snapshot
  }

  getSession(sessionId: string): Session | undefined {
    return this.byId.get(sessionId)
  }

  getSessionByBoard(boardId: string): Session | undefined {
    return this.byBoard.get(boardId)
  }

  /** The user's running session, if any (as owner, or as any seat's controller; in a tournament game only as a seat's player). */
  getSessionByUser(userId: string): Session | undefined {
    return this.byUser.get(userId)
  }

  /** Every running game the account owns or controls a seat in: an organizer may run several tournament games. */
  sessionsOf(userId: string): Session[] {
    return [...this.byId.values()].filter(s => s.status === 'active' && seatedUserIds(s).includes(userId))
  }

  /** The lobby's running game, if any. */
  getLobbySession(lobbyId: string): Session | undefined {
    const s = this.byLobby.get(lobbyId)
    return s?.status === 'active' ? s : undefined
  }

  /** Accounts seated in a running game, each once (the admin Activity page's online samples). */
  accountsInGame(): number {
    const ids = new Set<string>()
    for (const s of this.byId.values()) if (s.status === 'active') for (const u of claimedUserIds(s)) ids.add(u)
    return ids.size
  }

  getAllSessions(): Session[] {
    return Array.from(this.byId.values())
  }

  async deleteSession(sessionId: string, abortedByUserId: string | null = null): Promise<boolean> {
    return (await this.abort(sessionId, abortedByUserId, false)) !== 'none'
  }

  /**
   * A moderator voids a running ranked game: it ends aborted by nobody and says so in its last
   * snapshot. True only when this call aborted it; a game that finished or was aborted first (the
   * check runs in the session's queue, behind the input that ended it) is left as it is.
   */
  async voidSession(sessionId: string): Promise<boolean> {
    return (await this.abort(sessionId, null, true)) === 'aborted'
  }

  private async abort(sessionId: string, abortedByUserId: string | null, voided: boolean): Promise<'none' | 'unchanged' | 'aborted'> {
    const session = this.byId.get(sessionId)
    if (!session) return 'none'
    let outcome: 'unchanged' | 'aborted' = 'unchanged'
    await this.enqueue(sessionId, async () => {
      const wasActive = session.status === 'active'
      if (voided && !(wasActive && session.ranked)) return
      if (wasActive) {
        await this.store.abortSession(sessionId, new Date(), abortedByUserId)
        session.status = 'aborted'
        session.voided = voided
        outcome = 'aborted'
      }
      this.release(session)
      // Everyone still watching sees the game end before it goes away
      this.push(sessionId)
      this.forget(session)
      if (wasActive) await this.notifyEnded(this.endedOf(session, 'aborted', abortedByUserId, []))
    })
    return outcome
  }

  // A finished session no longer holds its boards, its players' one active slot or its lobby.
  // It stays in byId (until scheduleEviction's timer) so its final snapshot can still be shown.
  private release(session: Session): void {
    this.timers.stop(session.id)
    for (const b of seatBoards(session)) if (this.byBoard.get(b) === session) this.byBoard.delete(b)
    for (const u of claimedUserIds(session)) if (this.byUser.get(u) === session) this.byUser.delete(u)
    if (session.lobbyId !== null && this.byLobby.get(session.lobbyId) === session) this.byLobby.delete(session.lobbyId)
  }

  // A won game is forgotten once late watchers have had keepFinishedMs to see how it ended
  private scheduleEviction(session: Session): void {
    const timer = setTimeout(() => {
      this.forget(session)
    }, this.opts.keepFinishedMs ?? KEEP_FINISHED_MS)
    // A pending eviction never keeps the process alive
    timer.unref()
    this.evictions.set(session.id, timer)
  }

  private forget(session: Session): void {
    clearTimeout(this.evictions.get(session.id))
    this.evictions.delete(session.id)
    if (this.byId.get(session.id) !== session) return
    this.byId.delete(session.id)
    this.bots?.stop(session.id)
    this.timers.stop(session.id)
    this.rankedOutcomes.delete(session.id)
    this.opts.forgotten?.(session.id)
  }
}
