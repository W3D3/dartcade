import type { KillerGame } from '../../schema/game-ws.js'
import type { Trigger } from '../../shared/lights/index.js'

type V = Pick<KillerGame, 'seats'>

/** A seat becomes a killer, loses a life, or goes out. The win is the common game.won. */
export function killerTriggers(before: V | null, after: V): Trigger[] {
  if (before === null) return []
  return after.seats.flatMap((s, seat): Trigger[] => {
    const was = before.seats[seat]
    if (s.out && !was.out) return [{ kind: 'killer.out', seat }]
    if (s.lives < was.lives) return [{ kind: 'killer.lifeLost', seat }]
    return s.killer && !was.killer ? [{ kind: 'killer.made', seat }] : []
  })
}
