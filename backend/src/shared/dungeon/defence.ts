// What an enemy's defences do to a dart. resolve.ts applies it to each dart; the battle board reads it
// to mark every segment, so the screen can never disagree with the engine.
import type { Defences } from './content/types.js'
import { onSpot, type Hit } from './hit.js'

export type DefenceKind = 'weakness' | 'resist' | 'immune'

/** The damage multiplier each kind of defence applies to a dart that lands on one of its spots. */
export const DEFENCE_FACTOR: Record<DefenceKind, number> = { weakness: 2, resist: 0.5, immune: 0 }

const SPOTS: Record<DefenceKind, keyof Defences> = { weakness: 'weak', resist: 'resist', immune: 'immune' }

/** The defences that fire for this hit, in the order the engine applies them. */
export function defencesFiring(d: Defences, hit: Hit): DefenceKind[] {
  return (['weakness', 'resist', 'immune'] as const).filter(kind => d[SPOTS[kind]].some(spot => onSpot(hit, spot)))
}

export type DefenceMark = 'weak' | 'resist' | 'immune'

/** How a segment reads against these defences: its net multiplier says weak (above 1), strong (below 1, above 0), immune (0), or null for none. */
export function defenceMark(d: Defences, hit: Hit): DefenceMark | null {
  const mult = defencesFiring(d, hit).reduce((m, kind) => m * DEFENCE_FACTOR[kind], 1)
  return mult === 0 ? 'immune' : mult > 1 ? 'weak' : mult < 1 ? 'resist' : null
}
