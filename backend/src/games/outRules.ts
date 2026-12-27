// How a dart scores against what's left: X01's in/out rules, shared by every countdown game (X01, 121).
import type { Dart } from '../session/types.js'
import type { BullValue } from '../shared/checkout.js'
import { effectiveDartScore, isDouble } from '../shared/darts.js'

export type OutMode = 'straight' | 'double' | 'master'
export type { BullValue }

/** The dart may open (check-in) or finish (check-out) a player under the mode. */
export function meetsMode(dart: Dart, mode: OutMode): boolean {
  if (mode === 'straight') return true
  if (mode === 'double') return isDouble(dart)
  return isDouble(dart) || dart.segment.multiplier === 3
}

/** Nothing can finish from 1 unless any dart may finish. */
export const deadEnd = (score: number, outMode: OutMode) => score === 1 && outMode !== 'straight'

/** The score left after `dart`, or 'bust' (below 0, a dead-end 1, or 0 without the out rule). */
export function scoreDart(left: number, dart: Dart, outMode: OutMode, bullValue: BullValue): number | 'bust' {
  const next = left - effectiveDartScore(dart, bullValue)
  if (next < 0 || deadEnd(next, outMode) || (next === 0 && !meetsMode(dart, outMode))) return 'bust'
  return next
}
