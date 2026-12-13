import { refoldVisit } from './refold.js'
import { manualDart } from './manualDart.js'
import { chargeVisit, restartVisit } from './rankedClock.js'
import type { SystemAction } from './systemInput.js'
import type { BoardEvent, CommittedVisit, HistoryDart, Session, UserAction } from './types.js'
import { DARTS_PER_VISIT } from '../shared/darts.js'

/** One input to a game: a board event or a user action. */
export type GameInput =
  | { source: 'board'; event: BoardEvent }
  | { source: 'user'; action: UserAction }
  | { source: 'system'; action: SystemAction }

export type ApplyOutcome = {
  /** The visit this input committed, if any. */
  committed: CommittedVisit<unknown> | null
  /** The input decided the game. */
  won: boolean
  /** Undo put this committed visit (its number) back: its darts are open again. */
  reopened?: number
}

const NONE: ApplyOutcome = { committed: null, won: false }

type DartEvent = Extract<BoardEvent, { kind: 'dart.detected' }>
const isDart = (e: BoardEvent): e is DartEvent => e.kind === 'dart.detected'
const dartEvents = (session: Session): DartEvent[] => session.openVisitEvents.filter(isDart)

// The state after `events` of the open visit, each dart at the time it was thrown
const refoldOpen = (session: Session, events = session.openVisitEvents): unknown =>
  refoldVisit(
    session.module,
    session.committedState,
    events,
    session.openDarts.map(d => d.thrownAt.getTime()),
  )

/** A correction changes darts already thrown: no time passes for the game (see GameModule.onClock). */
const corrects = (input: GameInput): boolean =>
  input.source === 'board'
    ? input.event.kind === 'dart.corrected'
    : input.source === 'user' && (input.action.type === 'correct_dart' || input.action.type === 'undo_dart')

/** Darts and visits of a bull off (see withBullOff) don't count towards game stats. */
export function inBullOff(session: Session, state: unknown): boolean {
  const view = session.module.view(state, session.players)
  return 'phase' in view && view.phase === 'bulloff'
}

/** The bull off has its result and waits for a seat to start the game or throw again. */
export function bullOffDecided(session: Session, state: unknown): boolean {
  const view = session.module.view(state, session.players)
  return 'bullOff' in view && view.bullOff?.result != null
}

function hasWinner(session: Session, state: unknown): boolean {
  return session.module.view(state, session.players).winner !== null
}

/** Committing the open visit now (its darts in, not the bull off) would decide the game. */
export function takeoutWins(session: Session): boolean {
  if (session.module.noFinishHold) return false
  if (dartEvents(session).length === 0 || inBullOff(session, session.currentState)) return false
  const after = session.module.onBoardEvent(session.currentState, { kind: 'takeout.finished', data: {} }).state
  return hasWinner(session, after)
}

/**
 * The open visit decides the game once it's committed (a match-winning checkout, the last
 * target hit). It waits for Finish (the user's takeout) or the board's takeout, so a misread
 * dart can still be corrected while the darts are in; the engine drops the board's new visits
 * and darts until then. Only a visit that's over is held (locked, won, or three darts in): one
 * that would merely end the game if taken out now (121's last visit, X01's round limit) still
 * takes its next dart, and the engine holds an early takeout for it (see takeoutWins).
 */
export function awaitsFinish(session: Session): boolean {
  const darts = dartEvents(session).length
  const view = session.module.view(session.currentState, session.players)
  const over = darts >= DARTS_PER_VISIT || ('visitLocked' in view && view.visitLocked) || view.winner !== null
  return over && takeoutWins(session)
}

/**
 * Pulling the darts now ends the game, as Finish would: the winning visit is over, no early
 * takeout was held for it, and the board's darts aren't those of a visit Next player ended.
 */
export function takeoutFinishes(session: Session): boolean {
  return session.takeoutHeld !== true && !session.dartsLeftOnBoard && awaitsFinish(session)
}

/**
 * A visit is three darts: the board's darts past that, and its visit.opened while darts are
 * open (Undo put a visit back, or darts were entered by hand), neither grow nor restart it.
 */
export function overflowsVisit(session: Session, event: BoardEvent): boolean {
  const darts = dartEvents(session).length
  return (event.kind === 'visit.opened' && darts > 0) || (event.kind === 'dart.detected' && darts >= DARTS_PER_VISIT)
}

// Adds `delta` darts to the thrower in `state`, unless that's the bull off
function countDarts(session: Session, state: unknown, delta: number): void {
  if (inBullOff(session, state)) return
  const thrower = session.module.getCurrentPlayer(state)
  session.totalDarts[thrower] = Math.max(0, (session.totalDarts[thrower] ?? 0) + delta)
}

function markCorrected(session: Session, dartPos: number): void {
  session.openDarts = session.openDarts.map((m, i) => (i === dartPos ? { ...m, corrected: true } : m))
}

/**
 * Applies one input to a session: the only place a game's state changes. Live play and
 * replays of the input log both go through here, so they can't drift apart. `at` is when
 * the input happened (now, or the log entry's time). No I/O.
 */
export function applyInput(session: Session, input: GameInput, at: Date): ApplyOutcome {
  const up = session.module.getCurrentPlayer(session.currentState)
  const bullOffBefore = session.clock !== null && inBullOff(session, session.currentState)
  const decidedBefore = bullOffBefore && bullOffDecided(session, session.currentState)
  const outcome =
    !corrects(input) && timeRanOut(session, at)
      ? endNow(session)
      : input.source === 'board'
        ? applyBoardEvent(session, input.event, at)
        : input.source === 'user'
          ? applyUserAction(session, input.action, at)
          : forfeit(session, input.action.seats)
  // A game visit spends the time it ran over on its team's reserve. A bull off visit doesn't: the
  // wait for the board and the opponent isn't theirs to pay for, it only starts the next window.
  if (session.clock && outcome.committed) {
    if (outcome.committed.phase === 'game') chargeVisit(session.clock, teamOf(session)[up], at)
    else restartVisit(session.clock, at)
  }
  session.currentState = refoldOpen(session)
  // The bull off ended: the first game visit's window starts now, not at the last throw
  if (session.clock && bullOffBefore && !inBullOff(session, session.currentState)) restartVisit(session.clock, at)
  // A throw again after a tie: the next thrower's window starts when it's called for
  else if (session.clock && decidedBefore && !bullOffDecided(session, session.currentState)) restartVisit(session.clock, at)
  return outcome
}

function applyBoardEvent(session: Session, event: BoardEvent, at: Date): ApplyOutcome {
  // New darts, or the takeout, mean the board's darts are no longer those of the visit Next player ended
  if (event.kind !== 'board.status' && event.kind !== 'board.resync' && event.kind !== 'dart.corrected') session.dartsLeftOnBoard = false
  switch (event.kind) {
    case 'visit.opened':
      session.openVisitEvents.push(event)
      return NONE

    case 'dart.detected': {
      const view = session.module.view(session.currentState, session.players)
      if ('visitLocked' in view && view.visitLocked) return NONE
      countDarts(session, session.currentState, 1)
      session.openVisitEvents.push(event)
      session.openDarts.push({ source: 'camera', corrected: false, thrownAt: at })
      return NONE
    }

    case 'dart.corrected': {
      const darts = dartEvents(session)
      // Darts of another visit (put back by Undo, entered by hand) can share its index
      const pos = darts.findIndex(e => e.data.visit_id === event.data.visit_id && e.data.index === event.data.index)
      if (pos !== -1) {
        const target = darts[pos]
        session.openVisitEvents[session.openVisitEvents.indexOf(target)] = {
          kind: 'dart.detected',
          data: { ...target.data, dart: event.data.dart },
        }
        markCorrected(session, pos)
      }
      return NONE
    }

    case 'takeout.finished':
    case 'visit.cleared':
      if (isManualReset(event)) return clearOpenDarts(session)
      return commit(session, event, at)

    case 'board.resync':
      return clearOpenDarts(session)

    case 'board.status':
      return NONE
  }
}

/** The board's Reset button: it wipes the darts, but the visit and the turn go on. */
export function isManualReset(event: BoardEvent): boolean {
  const data = event.data
  return event.kind === 'visit.cleared' && typeof data === 'object' && data !== null && 'reason' in data && data.reason === 'manual_reset'
}

function clearOpenDarts(session: Session): ApplyOutcome {
  countDarts(session, session.currentState, -dartEvents(session).length)
  session.openVisitEvents = []
  session.openDarts = []
  return NONE
}

function applyUserAction(session: Session, action: UserAction, at: Date): ApplyOutcome {
  switch (action.type) {
    case 'undo_dart': {
      // Nothing open: the last committed visit comes back, darts and all, for its thrower
      if (!session.openVisitEvents.some(isDart)) return reopen(session)
      const events = session.openVisitEvents
      for (let i = events.length - 1; i >= 0; i--) {
        if (events[i].kind !== 'dart.detected') continue
        events.splice(i, 1)
        // A visit.opened left without darts goes too
        if (i > 0 && events[i - 1].kind === 'visit.opened' && !events.slice(i).some(isDart)) events.splice(i - 1, 1)
        session.openDarts = session.openDarts.slice(0, -1)
        countDarts(session, session.currentState, -1)
        break
      }
      return NONE
    }

    case 'correct_dart': {
      // Minigolf counts where a dart landed: a segment alone says nothing
      if (session.module.positionalDarts && !action.coords) return NONE
      const target = dartEvents(session).find((_, i) => i === action.visitIndex)
      if (target) {
        // The camera position no longer matches the corrected segment, so drop it,
        // unless the dart was moved to a new spot on the board
        const rest = { ...target.data.dart }
        delete rest.coords
        delete rest.polar
        session.openVisitEvents[session.openVisitEvents.indexOf(target)] = {
          kind: 'dart.detected',
          data: { ...target.data, dart: { ...rest, ...manualDart(action.segment, action.coords) } },
        }
        markCorrected(session, action.visitIndex)
      }
      return NONE
    }

    case 'takeout': {
      // An empty turn (nothing thrown or nothing detected) counts as three misses
      if (session.openVisitEvents.length === 0 && !inBullOff(session, session.currentState) && !hasWinner(session, session.currentState)) {
        const miss = { name: 'Miss', number: 0, bed: 'Outside', multiplier: 0 } as const
        session.openVisitEvents = [
          { kind: 'visit.opened', data: { visit_id: 'manual' } },
          ...Array.from({ length: DARTS_PER_VISIT }, (_, index) => ({
            kind: 'dart.detected' as const,
            data: { visit_id: 'manual', index, dart: manualDart({ ...miss }), source_seq: 0 },
          })),
        ]
        session.openDarts = Array.from({ length: DARTS_PER_VISIT }, () => ({ source: 'manual' as const, corrected: false, thrownAt: at }))
        countDarts(session, session.currentState, DARTS_PER_VISIT)
        session.currentState = refoldOpen(session)
      }
      if (session.openVisitEvents.length === 0) return NONE
      session.dartsLeftOnBoard = true
      return commit(session, { kind: 'takeout.finished', data: {} }, at)
    }

    case 'add_dart': {
      if (session.module.positionalDarts && !action.coords) return NONE
      const dartCount = dartEvents(session).length
      if (dartCount >= DARTS_PER_VISIT) return NONE
      // A finished visit (bust, checkout, win) takes no more darts
      const now = session.module.view(session.currentState, session.players)
      if (('visitLocked' in now && now.visitLocked) || now.winner !== null) return NONE
      if (session.openVisitEvents.length === 0) {
        session.openVisitEvents.push({ kind: 'visit.opened', data: { visit_id: 'manual' } })
      }
      // Use the state after the (possibly new) visit.opened to find the thrower
      countDarts(session, refoldOpen(session), 1)
      session.openVisitEvents.push({
        kind: 'dart.detected',
        data: { visit_id: 'manual', index: dartCount, dart: manualDart(action.segment, action.coords), source_seq: 0 },
      })
      session.openDarts.push({ source: 'manual', corrected: false, thrownAt: at })
      return NONE
    }

    case 'forfeit':
      // The engine fills in the seats (see authorizeAction); a forfeit without any changes nothing
      return forfeit(session, action.seats ?? [])

    default: {
      // The game module's own actions (e.g. the bull off's skip/rethrow/start) end the
      // open visit and become committed state
      const next = session.module.onUserAction(session.currentState, action).state
      if (next === session.currentState) return NONE
      session.committedState = next
      session.openVisitEvents = []
      session.openDarts = []
      session.undoable = []
      return { committed: null, won: hasWinner(session, next) }
    }
  }
}

/** The team of every seat (a seat's own index in singles). */
export const teamOf = (session: Session): number[] => session.module.teamsOf?.(session.committedState) ?? session.seats.map((_, i) => i)

// A game that keeps time hears the input's time first (see GameModule.onClock), until it is decided.
// True when that decided it: the time ran out before this input.
function timeRanOut(session: Session, at: Date): boolean {
  const mod = session.module
  if (!mod.onClock || hasWinner(session, session.currentState)) return false
  session.committedState = mod.onClock(session.committedState, at.getTime(), session.currentState)
  session.currentState = refoldOpen(session)
  return hasWinner(session, session.currentState)
}

// The seats give up: the game ends and they place last.
function forfeit(session: Session, seats: number[]): ApplyOutcome {
  if (seats.length === 0) return NONE
  session.forfeited = [...new Set([...session.forfeited, ...seats])].sort((a, b) => a - b)
  return endNow(session)
}

// The game ends now. The visit in progress doesn't count (mirrors board.resync).
function endNow(session: Session): ApplyOutcome {
  session.undoable = []
  countDarts(session, session.currentState, -dartEvents(session).length)
  session.openVisitEvents = []
  session.openDarts = []
  return { committed: null, won: true }
}

// Ends the open visit with `closing` (takeout.finished or visit.cleared) and describes it
function commit(session: Session, closing: BoardEvent, at: Date): ApplyOutcome {
  const mod = session.module
  const events = session.openVisitEvents
  const lead = events.slice(0, events[0]?.kind === 'visit.opened' ? 1 : 0)
  const start = refoldOpen(session, lead)
  const end = refoldOpen(session)
  const after = mod.onBoardEvent(end, closing).state

  if (!inBullOff(session, end)) {
    const owner = mod.getCurrentPlayer(end)
    session.totalVisits[owner] = (session.totalVisits[owner] ?? 0) + 1
  }

  const darts = dartEvents(session).map((e, index): HistoryDart => {
    const meta = session.openDarts[index]
    return {
      index,
      segment: e.data.dart.segment,
      coords: e.data.dart.coords ?? null,
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- openDarts can be shorter after an old log is replayed
      source: meta?.source ?? 'camera',
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- openDarts can be shorter after an old log is replayed
      corrected: meta?.corrected ?? false,
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- openDarts can be shorter after an old log is replayed
      thrownAt: (meta?.thrownAt ?? at).toISOString(),
    }
  })
  const visit: CommittedVisit<unknown> = {
    visit: session.visitCount,
    seat: mod.getCurrentPlayer(start),
    leg: mod.getLeg?.(start) ?? 0,
    phase: inBullOff(session, start) ? 'bulloff' : 'game',
    committedAt: at.toISOString(),
    darts,
    start,
    end,
    after,
  }

  // Bull off visits can't be undone (its result is the game's start)
  session.undoable =
    visit.phase === 'game'
      ? [
          ...session.undoable,
          { committedState: session.committedState, openVisitEvents: events, openDarts: session.openDarts, seat: visit.seat },
        ]
      : []
  session.visitCount++
  session.committedState = after
  session.openVisitEvents = []
  session.openDarts = []
  return { committed: visit, won: hasWinner(session, after) }
}

// Undo with nothing open: the game goes back to before the last committed visit and its darts
// are the open visit again, to correct and commit anew
function reopen(session: Session): ApplyOutcome {
  const last = session.undoable.at(-1)
  if (!last) return NONE
  session.undoable = session.undoable.slice(0, -1)
  // The visit is open again: pulling its darts ends it
  session.dartsLeftOnBoard = false
  session.committedState = last.committedState
  session.openVisitEvents = last.openVisitEvents
  session.openDarts = last.openDarts
  session.totalVisits[last.seat] = Math.max(0, (session.totalVisits[last.seat] ?? 0) - 1)
  session.visitCount--
  return { committed: null, won: false, reopened: session.visitCount }
}
