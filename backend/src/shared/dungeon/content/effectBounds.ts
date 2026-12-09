// The values each effect kind may take in content an admin edits (segment items, artifacts).
import type { EffectKind } from './types.js'

/** The values each effect may take, so a typo can't make a fight unwinnable or endless. */
export const EFFECT_BOUNDS: Record<EffectKind, { min: number; max: number }> = {
  base_add: { min: -100, max: 200 },
  mult_add: { min: -5, max: 5 },
  mult_mul: { min: 0, max: 10 },
  block: { min: 0, max: 200 },
  heal: { min: 0, max: 200 },
  burn: { min: 0, max: 200 },
  chill: { min: 1, max: 1 },
  gold: { min: 0, max: 500 },
  damage: { min: 0, max: 500 },
}

export const EFFECT_KINDS = [
  'base_add',
  'mult_add',
  'mult_mul',
  'block',
  'heal',
  'burn',
  'chill',
  'gold',
  'damage',
] as const satisfies readonly EffectKind[]
