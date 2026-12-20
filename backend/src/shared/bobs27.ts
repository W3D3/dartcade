// Bob's 27's rounds, shared by the game and the SPA: round n aims at the double of targetsOf(cfg)[n - 1].
import { isInnerBull } from './board.js'

export const BULL = 25
export const START_SCORE = 27

/** The numbers whose doubles the rounds aim at: 1 to 20, then the bull when it's on. */
export const targetsOf = (cfg: { bull: boolean }): number[] => {
  const doubles = Array.from({ length: 20 }, (_, i) => i + 1)
  return cfg.bull ? [...doubles, BULL] : doubles
}

/** What a hit on the target adds, and what a round without one takes away: the double (the bull 50). */
export const valueOf = (target: number): number => target * 2

/** The target's label: D7, Bull. */
export const targetLabel = (target: number): string => (target === BULL ? 'Bull' : `D${target}`)

/** A dart on the round's double; the bull round counts only the inner bull. */
export function isHit(dart: { segment: { number: number; multiplier: number } }, target: number): boolean {
  const { number, multiplier } = dart.segment
  if (multiplier === 0) return false
  return target === BULL ? isInnerBull(dart.segment) : number === target && multiplier === 2
}

/** A round without a hit on `target` would leave `score` below zero, so the player would be out. */
export const missWouldEnd = (score: number, target: number): boolean => score - valueOf(target) < 0
