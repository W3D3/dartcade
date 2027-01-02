// Resetting the board after a light change. Board Manager finds a dart by comparing each camera frame with the
// empty board it saw when the visit started, and the cameras keep adjusting to the light: a reset once the new
// light has settled makes it look at the empty board again, under that light. A reset also wipes every dart it
// holds, so only an effect that plays on a clear board may ask for one.
import type { EffectChange, Rule, TriggerKind } from './types.js'

/** When an effect's trigger plays: on a clear board, while darts are on it, or during the takeout. One entry per
 *  trigger, so a new trigger fails the typecheck until it says whether it may reset. */
const PLAYS: Record<TriggerKind, 'clear' | 'darts' | 'takeout'> = {
  turn: 'clear',
  lobby: 'clear',
  'takeout.finished': 'clear',
  'calibration.finished': 'clear',
  'takeout.started': 'takeout',
  'game.won': 'darts',
  'bulloff.won': 'darts',
  visit: 'darts',
  bust: 'darts',
  checkout: 'darts',
  'cricket.closed': 'darts',
  'p121.made': 'darts',
  'golf.sunk': 'darts',
  'hilo.lifeLost': 'darts',
  'killer.made': 'darts',
  'killer.lifeLost': 'darts',
  'killer.out': 'darts',
  'dungeon.hit': 'darts',
  'dungeon.kill': 'darts',
  'dungeon.hurt': 'darts',
  'dungeon.victory': 'darts',
  'dungeon.defeat': 'darts',
  'defuse.cut': 'darts',
  'defuse.bust': 'darts',
  'defuse.defused': 'darts',
  'defuse.boom': 'darts',
}

/** How long after the light stopped changing the board resets, by default, and the range a player may pick. WLED
 *  fades in 0.7 s, then the cameras settle. */
export const RESET_AFTER_MS = { default: 1500, min: 500, max: 5000 } as const

/** Why an effect can't reset the board, or null when it can. */
export function resetBlocked(trigger: TriggerKind): string | null {
  switch (PLAYS[trigger]) {
    case 'clear':
      return null
    case 'darts':
      return 'It plays while darts are on the board, and a reset would wipe them.'
    case 'takeout':
      return 'It plays during the takeout, before the board is clear.'
  }
}

/** How long after the rule is sent the board resets: its settle time, after the flash for a flash. Null: no reset. */
export function resetDelay(rule: Rule): number | null {
  if (rule.resetAfterMs === undefined || resetBlocked(rule.when.trigger) !== null) return null
  return (rule.type === 'flash' ? (rule.holdMs ?? 0) : 0) + rule.resetAfterMs
}

/** The rule (a profile's, or the API's shape of it) with `change` applied; a null reset removes it. */
export function changedRule<R extends { enabled: boolean; resetAfterMs?: number }>(rule: R, change: EffectChange): R {
  const { resetAfterMs: _, ...rest } = rule
  const reset = change.resetAfterMs === undefined ? rule.resetAfterMs : (change.resetAfterMs ?? undefined)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- R minus resetAfterMs, with it put back as it should be
  return { ...rest, enabled: change.enabled ?? rule.enabled, ...(reset !== undefined && { resetAfterMs: reset }) } as R
}
