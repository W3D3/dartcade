// The Clockmaster's clock (spec docs/superpowers/specs/2026-12-06-clockmaster-design.md): the enemy is
// weak on the clock's number and immune on the two numbers beside it on the board. A dart on the clock
// number moves it on by the dart's ring (single 1, double 2, treble 3, 20 wraps to 1, as Around the
// Clock's multiplier advance), after its damage; three such darts in a row stun the enemy.
import { SEGS } from '../board.js'
import type { Defences } from './content/types.js'
import type { Hit } from './hit.js'

/** The number the enemy is weak on, and the darts in a row that hit it this round. */
export type Clock = { at: number; streak: number }

/** Clock hits in a row that stun. */
export const STUN_STREAK = 3

const STEPS: Partial<Record<Hit['ring'], number>> = { single: 1, double: 2, treble: 3 }

/** The two numbers beside `n` on the board (anticlockwise, clockwise): 20 and 18 for the 1. */
export function besideOnBoard(n: number): [number, number] {
  const i = SEGS.indexOf(n)
  return [SEGS[(i + 19) % 20], SEGS[(i + 1) % 20]]
}

/** The entry's defences with the clock's: weak on its number, immune beside it. */
export const withClock = (d: Defences, clock: Clock): Defences => ({
  weak: [...d.weak, { number: clock.at }],
  resist: d.resist,
  immune: [...d.immune, ...besideOnBoard(clock.at).map(number => ({ number }))],
})

/** Defences with the clock's spots moved to `to` (withClock adds them last). */
export const moveClock = (d: Defences, to: Clock): Defences =>
  withClock({ weak: d.weak.slice(0, -1), resist: d.resist, immune: d.immune.slice(0, -2) }, to)

/** The clock once `hit` landed on its enemy, and whether that dart completed a stun streak. */
export function turnClock(clock: Clock, hit: Hit): { clock: Clock; stun: boolean } {
  const steps = hit.number === clock.at ? STEPS[hit.ring] : undefined
  if (steps === undefined) return { clock: { at: clock.at, streak: 0 }, stun: false }
  const at = ((clock.at - 1 + steps) % 20) + 1
  const stun = clock.streak + 1 >= STUN_STREAK
  return { clock: { at, streak: stun ? 0 : clock.streak + 1 }, stun }
}
