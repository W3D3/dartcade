// The full-screen callouts over the game for its big moments (design: the canvas's Callouts page, FX-*).
// Decided from consecutive snapshots by the same visitOutcome the caller speaks from, so the words on screen
// come with the voice; only the step of the dart that made it plays one: never the first snapshot (a page load),
// another game's, a reconnect or a correction.
import { MAX_VISIT } from '$shared/darts.js'
import { sum } from '$shared/math.js'
import { visitOutcome } from '$shared/visitOutcome.js'
import type { GameSettings } from './gameSettings.js'
import type { Snapshot } from './ws.js'

export type Callout = {
  kind: 'max'
  name: string
  /** Which of the thrower's 180s this match it is, 1-based. */
  nth: number
  /** The score before the visit and after it. */
  from: number
  to: number
}

/** How long each callout plays, in ms (its keyframes' duration). */
export const CALLOUT_MS: Record<Callout['kind'], number> = { max: 4600 }

/** The setting that turns each callout off. */
const SETTING: Record<Callout['kind'], keyof Pick<GameSettings, 'callout180'>> = { max: 'callout180' }

/** The callout a step from `prev` to `next` reveals, if any. */
export function calloutFor(prev: Snapshot | null, next: Snapshot): Callout | null {
  if (prev?.sessionId !== next.sessionId || prev.gameId !== 'x01' || next.gameId !== 'x01') return null
  // Only the step of the dart that made it: not a reconnect that missed darts, nor a resent snapshot
  if (sum(next.game.totalDarts) !== sum(prev.game.totalDarts) + 1) return null
  const o = visitOutcome(prev.game, next.game)
  if (o?.kind !== 'visit' || o.total !== MAX_VISIT) return null
  const g = next.game
  return {
    kind: 'max',
    name: next.players[o.seat]?.name ?? '',
    // The open visit counts at the takeout
    nth: g.count180[o.seat] + 1,
    from: g.visitStartScores[o.seat],
    to: g.scores[o.seat],
  }
}

export const calloutOn = (c: Callout, settings: Pick<GameSettings, 'callout180'>): boolean => settings[SETTING[c.kind]]
