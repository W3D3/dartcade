// Resets the board after a light effect that asks for it (`resetAfterMs`; shared/lights/reset.ts says which may): once the
// light has settled, Board Manager looks at the empty board again, under the new light. A reset wipes every dart Board
// Manager holds, so it only goes out on a clear board: no dart since the takeout finished, no takeout running, no open
// dart in the game, and at most once between two takeouts (a reset is no takeout, so it can't set off another).
import type { LogFields, Warn } from '../log.js'

export type ResetDeps = {
  /** The board's lights are on and its "Reset the board after lights" switch too. */
  enabled: (boardId: string) => Promise<boolean>
  online: (boardId: string) => boolean
  /** The board's game holds a dart not taken out yet. */
  dartsOpen: (boardId: string) => boolean
  reset: (boardId: string) => Promise<{ ok: true } | { ok: false; error: string }>
  later: (ms: number, fn: () => void) => void
  info: (message: string, fields: LogFields) => void
  warn: Warn
  /** Counts each reset's outcome: `sent`, `failed`, or the reason it was skipped. */
  count: (outcome: ResetSkip | 'sent' | 'failed') => void
}

export type ResetSkip = 'switched off' | 'offline' | 'dart in visit' | 'takeout in progress' | 'darts in game' | 'already reset'

/** Why the board must not reset now, or null when it may; the first reason that holds. */
export function resetBlocker(s: {
  enabled: boolean
  online: boolean
  dartInVisit: boolean
  takeout: boolean
  dartsOpen: boolean
  resetSinceTakeout: boolean
}): ResetSkip | null {
  if (!s.enabled) return 'switched off'
  if (!s.online) return 'offline'
  if (s.takeout) return 'takeout in progress'
  if (s.dartInVisit) return 'dart in visit'
  if (s.dartsOpen) return 'darts in game'
  if (s.resetSinceTakeout) return 'already reset'
  return null
}

export class BoardResetter {
  /** The reset due on a board; a newer one replaces it, a dart or a takeout cancels it. */
  private pending = new Map<string, { token: symbol; trigger: string }>()
  /** Boards with a dart since their takeout finished. */
  private dartInVisit = new Set<string>()
  private takeout = new Set<string>()
  private resetSinceTakeout = new Set<string>()

  constructor(private readonly deps: ResetDeps) {}

  /** Resets `boardId` in `ms`, unless something stops it by then. */
  schedule(boardId: string, ms: number, trigger: string): void {
    const token = Symbol()
    this.pending.set(boardId, { token, trigger })
    this.deps.later(ms, () => {
      if (this.pending.get(boardId)?.token !== token) return
      this.pending.delete(boardId)
      void this.send(boardId, trigger).catch((err: unknown) => {
        this.deps.warn('board reset after lights failed', { boardId, err })
      })
    })
  }

  /** Follows the board's events (after the game applied them). */
  onBoardEvent(boardId: string, kind: string): void {
    switch (kind) {
      case 'visit.opened':
      case 'dart.detected':
        this.dartInVisit.add(boardId)
        this.cancel(boardId, 'dart in visit')
        return
      case 'takeout.started':
        this.takeout.add(boardId)
        this.cancel(boardId, 'takeout in progress')
        return
      case 'takeout.finished':
        this.takeout.delete(boardId)
        this.dartInVisit.delete(boardId)
        this.resetSinceTakeout.delete(boardId)
        return
      case 'visit.cleared':
        this.dartInVisit.delete(boardId)
    }
  }

  private cancel(boardId: string, reason: ResetSkip): void {
    const due = this.pending.get(boardId)
    if (!due) return
    this.pending.delete(boardId)
    this.skipped(boardId, reason, due.trigger)
  }

  private skipped(boardId: string, reason: ResetSkip, trigger: string): void {
    this.deps.info(`board reset skipped: ${reason}`, { boardId, reason, trigger })
    this.deps.count(reason)
  }

  private async send(boardId: string, trigger: string): Promise<void> {
    const reason = resetBlocker({
      enabled: await this.deps.enabled(boardId),
      online: this.deps.online(boardId),
      dartInVisit: this.dartInVisit.has(boardId),
      takeout: this.takeout.has(boardId),
      dartsOpen: this.deps.dartsOpen(boardId),
      resetSinceTakeout: this.resetSinceTakeout.has(boardId),
    })
    if (reason) {
      this.skipped(boardId, reason, trigger)
      return
    }
    this.resetSinceTakeout.add(boardId)
    const result = await this.deps.reset(boardId)
    if (!result.ok) {
      this.deps.count('failed')
      this.deps.warn('board reset after lights failed', { boardId, trigger, error: result.error })
      return
    }
    this.deps.count('sent')
    this.deps.info('board reset after lights', { boardId, trigger })
  }
}
