import type {
  ADetectedDart,
  BoardManagerSegment,
  DartDetectedData,
  DartCorrectedData,
  TakeoutFinishedData,
  VisitOpenedData,
  VisitClearedData,
  BoardResyncData,
  BoardStatusData,
} from '../schema/types.js'
import type { UserAction } from '../schema/game-ws.js'
import type { BotSpeed } from '../shared/botLevels.js'
import type {
  AtcView,
  Catch40ModuleView,
  CricketModuleView,
  DungeonView,
  HiloModuleView,
  MinigolfView,
  MissionView,
  P121ModuleView,
  ShanghaiModuleView,
  Bobs27ModuleView,
  DefuseView,
  SoccerModuleView,
  KillerModuleView,
  X01ModuleView,
} from './views.js'
import type { Rng } from './rng.js'
import type { RankedMode } from '../shared/ranked.js'
import type { RankedClock, RankedRules } from './rankedClock.js'
import type { components } from '../schema/api.js'

// Aliases for shorter names throughout the backend
export type Dart = ADetectedDart
export type Segment = BoardManagerSegment
export type {
  DartDetectedData,
  DartCorrectedData,
  TakeoutFinishedData,
  VisitOpenedData,
  VisitClearedData,
  BoardResyncData,
  BoardStatusData,
}

export type Player = { name: string }

/** What makes a game ranked: the queue it came from and the accounts of each side. */
/** A ranked player at the start: the rating they were matched on, their rank (null while placing),
 *  the placement matches they had played and what the game stood to win or lose them (null while placing). */
export type RankedEntry = { rating: number; rankIndex: number | null; matches: number; stakes: { win: number; loss: number } | null }

export type RankedGame = {
  mode: RankedMode
  sides: [string[], string[]]
  /** What each player went into the game with, by user id. */
  entries: Record<string, RankedEntry>
  /** The rules the flags gave it at the start; null for a game from before them (no clock). */
  rules: RankedRules | null
}

/** A point in board units (see backend/src/shared/board.ts) — what botTarget aims a dart at. */
export type Point = { x: number; y: number }

/** A bot seat's settings: how accurate it is (see backend/src/bots/levels.ts) and how fast it throws (bots/pacing.ts). */
export type BotConfig = { level: number; speed: BotSpeed }

/** A seat: the player, who may act for them, and where their darts come from (null = by hand).
 *  `bot`: the server throws for this seat itself (see backend/src/bots/); null for a human or
 *  a guest, whose darts come from a board or their controller's manual entry. */
export type Seat = {
  name: string
  userId: string | null
  controllerUserId: string
  boardId: string | null
  boardName: string | null
  bot: BotConfig | null
}

export type BmStatus = { status: string; running: boolean; event: string }

export type Effect = { type: 'board.reset' }

export type { Snapshot } from '../schema/game-ws.js'
export type { UserAction }

/**
 * A board event as the games see it, discriminated by `kind`. The dart events carry
 * their (validated, see parseBoardEvent) data; the other kinds only mark a point in the
 * visit and their data is kept as received, unread.
 */
export type BoardEvent =
  | { kind: 'dart.detected'; data: DartDetectedData }
  | { kind: 'dart.corrected'; data: DartCorrectedData }
  | { kind: 'visit.opened'; data: unknown }
  | { kind: 'takeout.finished'; data: unknown }
  | { kind: 'visit.cleared'; data: unknown }
  | { kind: 'board.resync'; data: unknown }
  | { kind: 'board.status'; data: unknown }

export type ConfigFieldMeta = {
  label: string
  tooltip?: string
  options?: { value: string | number | boolean; label: string }[]
}

/** A dart of a committed visit, as the history keeps it. */
export type HistoryDart = components['schemas']['HistoryDart']
export type DartSource = HistoryDart['source']

/** What the engine knows about a dart of the open visit (in dart order). */
/** A committed visit as Undo restores it: the state before it, and its open darts. */
export type UndoableVisit = { committedState: unknown; openVisitEvents: BoardEvent[]; openDarts: DartMeta[]; seat: number }

export type DartMeta = { source: DartSource; corrected: boolean; thrownAt: Date }
export type X01Detail = components['schemas']['X01Detail']
export type AtcDetail = components['schemas']['AtcDetail']
export type MinigolfDetail = components['schemas']['MinigolfDetail']
export type P121Detail = components['schemas']['P121Detail']
export type Catch40Detail = components['schemas']['Catch40Detail']
export type HiloDetail = components['schemas']['HiloDetail']
export type ShanghaiDetail = components['schemas']['ShanghaiDetail']
export type Bobs27Detail = components['schemas']['Bobs27Detail']
export type DefuseDetail = components['schemas']['DefuseDetail']
export type SoccerDetail = components['schemas']['SoccerDetail']
export type KillerDetail = components['schemas']['KillerDetail']
export type CricketDetail = components['schemas']['CricketDetail']
export type MissionDetail = components['schemas']['MissionDetail']
export type DungeonDetail = components['schemas']['DungeonDetail']
export type MatchStats = components['schemas']['MatchStats']
export type StatRow = components['schemas']['StatRow']
export type VisitPhase = 'game' | 'bulloff'

/** A visit as it was committed, with the game state around it (see applyInput). */
export interface CommittedVisit<S> {
  /** Per-session visit number, from 0. */
  visit: number
  seat: number
  leg: number
  phase: VisitPhase
  committedAt: string
  darts: HistoryDart[]
  /** State after the visit's visit.opened. */
  start: S
  /** State after its last dart, before it was committed. */
  end: S
  /** State once committed. */
  after: S
}

/** One seat's result once a game is won. */
export type SeatResult = { placement: number; stats: Record<string, number> }

/** A seat's result as stored: the module's result plus where the seat threw in the game (0 = first). */
export type FinishedSeat = SeatResult & { throwPosition: number; forfeited: boolean }

/** Counts the engine keeps per seat (bull off excluded). */
export type SummaryContext = { totalDarts: number[]; totalVisits: number[] }

/** What a game's off-thread work produced, keyed by the game; kept by one replay, so a long game's results aren't evicted from the game's shared cache. */
export type ResolvedWork<R = unknown> = Map<string, R>

/**
 * Off-thread work a game's reducers need before they can run (Minigolf's 3D shots, which take tens
 * of ms and would hold up every other game on this thread). The reducers stay pure and
 * synchronous: while a fold runs inside `within`, a result that isn't ready throws instead of
 * blocking, and `resolve` produces it off-thread first.
 */
export interface InputWork<R = unknown> {
  /**
   * Plays `play` (a throwaway fold of one input; it is called again after each round of work, so
   * it must start from a fresh copy of the session each time) and runs, off-thread, whatever it
   * finds missing. Results go in `into` if given, else in the game's shared cache. Any other error
   * is left for the real fold to raise.
   */
  resolve(play: () => void, into?: ResolvedWork<R>): Promise<void>
  /** Runs the real fold, finding what `resolve` stored (in `from` if given) and never blocking. */
  within<T>(fn: () => T, from?: ResolvedWork<R>): T
}

/**
 * A game. `V` is what view() returns, `Id` the game's id (a literal for registered
 * games, so a session's module tells which snapshot shape it produces), `D` what
 * detail() returns.
 */
export interface GameModule<
  S,
  Cfg = Record<string, never>,
  V extends object = Record<string, unknown>,
  Id extends string = string,
  D = unknown,
> {
  id: Id
  /** Bumped when a rule change would replay old games' logs differently. */
  version: number
  defaultConfig: Cfg
  configMeta?: Record<string, ConfigFieldMeta>
  /** Can be played in teams: its config takes `format` and `teams` (see games/teams.ts). */
  teams?: true
  /** Its view has a running score the match screen's caller announces (visit totals, busts, checkouts; see lib/caller/calls.ts). */
  scoreBased?: true
  /** The team index of every seat (a game with `teams`; in singles the seat itself). */
  teamsOf?(s: S): number[]
  /** Darts count by where they landed (Minigolf): manual darts and corrections without a spot
   *  on the board are refused. */
  positionalDarts?: true
  /** The visit that wins the game commits like any other, without waiting for a Finish button
   *  (see awaitsFinish): in Minigolf that button would give away that the putt drops. */
  noFinishHold?: true
  /** Off-thread work its reducers need; the engine and replays run it before folding an input. */
  inputWork?: InputWork
  /** Reject a config that can't be played with these players; returns the reason. */
  validate?(cfg: Cfg, players: Player[]): string | null
  /**
   * Fills in what the game needs from outside it (Minigolf: the published course) just before it
   * starts; the result is the config stored and replayed, so `init` stays pure. Throws
   * InvalidConfigError when the config can't be played. `rng` is seeded per game.
   */
  prepareConfig?(cfg: Cfg, rng: Rng): Promise<Cfg>
  /** Options for a config field read at request time (Minigolf's courses), in place of configMeta's; null keeps those. */
  liveOptions?(field: string): Promise<{ value: string; label: string }[] | null>
  /** `rng` drives any random setup; the engine passes one seeded per game. `version` is the
   *  `version` the game was created with (an older one when a stored game is replayed). */
  init(cfg: Cfg, players: Player[], rng?: Rng, version?: number): S
  getCurrentPlayer(s: S): number
  /**
   * A game that keeps time (Missions): the server's time (ms since the epoch) of every input, before
   * the input applies, until the game is decided. Logged inputs keep their time, so a replay gives
   * the same state. A state this decides (time ran out) ends the game; the open visit doesn't count.
   * `current` is the state with the open visit folded in: a clock the visit already stopped (a run
   * the deciding dart ended) must not move. The open visit is folded with each dart's own time
   * (refoldVisit: `current` is `s` there), so a corrected dart counts when it was thrown; a
   * correction itself (correct_dart, undo_dart, the board's dart.corrected) takes no time.
   */
  onClock?(s: S, now: number, current: S): S
  onBoardEvent(s: S, e: BoardEvent): { state: S; effects?: Effect[] }
  onUserAction(s: S, a: UserAction): { state: S; effects?: Effect[] }
  view(s: S, players: Player[]): V
  /**
   * Where seat `seatIndex` (which is up, and is a bot) should aim its next dart, given the
   * game's own state and how many darts it's thrown so far this visit (0-2). Returns
   * `'takeout'` when the visit is over and the bot should take its darts out instead of
   * throwing. A module that doesn't define this can't have a bot seat — see
   * LobbyService.addGuest and games/index.ts's `supportsBots`. `dartsThrown` is passed in
   * (rather than derived by the module itself) because it's engine-level truth
   * (session.openVisitEvents), not something every game's own state necessarily tracks the
   * same way. A bull off (any wrapped game) is handled by the scheduler itself, never through
   * this hook — see backend/src/bots/scheduler.ts.
   *
   * A module that defines this must also produce a `view()` satisfying `BotCapableView` in
   * backend/src/bots/scheduler.ts (`winner`, `visitLocked` if its visits can lock, and — when
   * wrapped by `withBullOff` — `phase`/`bullOff`). How fast it throws is the bot's own (`BotConfig`).
   */
  botTarget?(s: S, seatIndex: number, dartsThrown: number): Point | 'takeout' | null
  /**
   * How long (ms) the screen still plays what the last input did before a bot may throw the next
   * visit's first dart: a dart there ends that animation (Minigolf's roll). The bot's own pace
   * comes on top. Absent: nothing to wait for.
   */
  botWait?(s: S): number
  /** The leg the current visit belongs to (0-based); single-leg games leave it out. */
  getLeg?(s: S): number
  /** The result once the game is won: one entry per seat, in seat order. */
  summarize(s: S, ctx: SummaryContext): SeatResult[]
  /** Seats in the order they threw (e.g. as a bull off decided); seat order when left out. */
  throwOrder?(s: S): number[]
  /** The game's detail for GET /api/games/:id, built from its replayed visits. */
  detail(visits: CommittedVisit<S>[], final: S): D
  /** The match stats for GET /api/games/:id, from the same replay as detail(); none when left out. */
  matchStats?(visits: CommittedVisit<S>[], final: S): MatchStats
}

/** A registered game with its state type erased; `id` tells which view (and snapshot) it produces. */
export type AnyGameModule =
  | GameModule<unknown, GameConfig, X01ModuleView, 'x01', X01Detail>
  | GameModule<unknown, GameConfig, AtcView, 'atc', AtcDetail>
  | GameModule<unknown, GameConfig, P121ModuleView, 'p121', P121Detail>
  | GameModule<unknown, GameConfig, Catch40ModuleView, 'catch40', Catch40Detail>
  | GameModule<unknown, GameConfig, MinigolfView, 'minigolf', MinigolfDetail>
  | GameModule<unknown, GameConfig, HiloModuleView, 'hilo', HiloDetail>
  | GameModule<unknown, GameConfig, CricketModuleView, 'cricket', CricketDetail>
  | GameModule<unknown, GameConfig, MissionView, 'mission', MissionDetail>
  | GameModule<unknown, GameConfig, ShanghaiModuleView, 'shanghai', ShanghaiDetail>
  | GameModule<unknown, GameConfig, KillerModuleView, 'killer', KillerDetail>
  | GameModule<unknown, GameConfig, DungeonView, 'dungeon', DungeonDetail>
  | GameModule<unknown, GameConfig, Bobs27ModuleView, 'bobs27', Bobs27Detail>
  | GameModule<unknown, GameConfig, DefuseView, 'defuse', DefuseDetail>
  | GameModule<unknown, GameConfig, SoccerModuleView, 'soccer', SoccerDetail>

/** A game's config as the API and the database carry it (a JSON object). */
export type GameConfig = Record<string, unknown>

export interface Session {
  id: string
  /** The seated accounts' profile pictures, by user id; a guest or bot has none. */
  avatars: Map<string, components['schemas']['Avatar']>
  /** Who owns each seat's board, by board id (a deleted board has none): its owner may correct the seat's darts. */
  boardOwners: Map<string, string>
  /** The host: started the game; may start the bull off and abort. */
  ownerUserId: string
  /** The local game's board (null for lobby games: see seats). */
  boardId: string | null
  /** The lobby the game was started from; null for a local game. */
  lobbyId: string | null
  /** The lobby's name at the start, for the match header; null for a local game. */
  lobbyName: string | null
  /**
   * The tournament match the game is played for; null otherwise. It is bound to no device: any
   * device of its host or a seat's controller opens it by its id, so a match left (paused) on one
   * device goes on from another.
   */
  tournamentMatchId: string | null
  seats: Seat[]
  players: Player[]
  module: AnyGameModule
  committedState: unknown
  openVisitEvents: BoardEvent[]
  /** One entry per dart.detected in openVisitEvents, same order. */
  openDarts: DartMeta[]
  currentState: unknown
  /** The board's takeout ended a visit that would decide the game and was held for Finish (see
   *  takeoutWins): the board's events are dropped until the visit is committed or has no darts
   *  left; user actions still apply. Not logged: held events aren't. */
  takeoutHeld?: boolean
  status: 'active' | 'finished' | 'aborted'
  createdAt: Date
  /** Seed of the generator passed to init(); stored so a replay sets the game up the same way. */
  seed: number
  /** The live generator seeded from `seed`, continuing past whatever init() drew from it.
   *  Bots draw from this for every decision, so a session's bot throws are reproducible
   *  for a given seed within one live run (see docs/superpowers/specs/2026-10-06-dart-bots-design.md). */
  rng: Rng
  /** Visits committed so far; numbers the next one. */
  visitCount: number
  /** seq of the next input log entry. */
  nextSeq: number
  totalDarts: number[]
  totalVisits: number[]
  /** Started by the ranked queue; null for any other game. No player owns it: nobody aborts it (leaving forfeits) and either side starts its bull off. */
  ranked: RankedGame | null
  /** A moderator voided this ranked game while it ran: aborted, never rated. */
  voided?: boolean
  /** The ranked time limit (session/rankedClock.ts); null without rules. */
  clock: RankedClock | null
  /** Seat indices that have forfeited, ascending. */
  forfeited: number[]
  /** The game's committed visits since the bull off, newest last, as they were before each was
   *  committed: Undo with no darts open puts the last one back (see applyInput). */
  undoable: UndoableVisit[]
  /** Next player (the user's takeout) ended the last visit while its darts may still be in the
   *  board: pulling them must not end the next visit too (the engine drops that takeout). */
  dartsLeftOnBoard: boolean
  /** Latest board.status per board id. */
  boardStatus: Map<string, BmStatus>
}
