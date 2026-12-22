// What one finished game adds to each achievement's count. Pure: it reads the same ChallengeGame
// the challenges do (progression/facts.ts), so typed-in darts count for neither. Which modes count
// for an achievement is shared/achievements.ts (`modesOf`); a counter only says how.
import type { ChallengeGame, Seg } from '../progression/challenges.js'
import { visitTier } from '../shared/darts.js'
import { achievement, modesOf } from '../shared/achievements.js'
import { isInnerBull } from '../shared/board.js'

const isBull = (s: Seg) => s.n === 25 && s.m === 2
const isDouble = (s: Seg) => s.m === 2
const inner = (s: Seg) => isInnerBull({ number: s.n, multiplier: s.m })
/** The same double twice: one segment at multiplier 2, or the inner bull in either encoding (25x2, 50). */
const sameDouble = (a: Seg, b: Seg) => (inner(a) && inner(b)) || (isDouble(a) && isDouble(b) && a.n === b.n)

const counters: Record<string, (g: ChallengeGame) => number> = {
  'x01.180': g => g.visits.filter(v => !v.bust && visitTier(v.scored ?? 0) === 'max').length,
  'x01.bigFish': g => g.checkouts.filter(c => c.value === 170).length,
  'x01.babyFish': g => g.checkouts.filter(c => c.value === 130 && isInnerBull({ number: c.last.n, multiplier: c.last.m })).length,
  'x01.tonPlus': g => g.visits.filter(v => !v.bust && visitTier(v.scored ?? 0) !== null).length,
  'x01.tonPlusOut': g => g.checkouts.filter(c => c.value >= 100).length,
  'x01.bedAndBreakfast': g => g.visits.filter(v => !v.bust && v.scored === 26).length,
  'x01.royalBreakfast': g =>
    g.visits.filter(v => !v.bust && v.segs.length === 3 && [5, 20, 1].every(n => v.segs.some(s => s.n === n && s.m === 3))).length,
  'x01.bullseye': g => g.visits.reduce((a, v) => a + v.segs.filter(isBull).length, 0),
  'x01.bullFinish': g => g.checkouts.filter(c => isBull(c.last)).length,
  'x01.doubleTheDoubles': g => g.checkouts.filter(c => c.prev !== undefined && sameDouble(c.last, c.prev)).length,
  'x01.madhouse': g => g.checkouts.filter(c => c.last.n === 1 && isDouble(c.last)).length,
}

/** The achievement ids this game moved, with how much each count grows. Nothing for a game that doesn't qualify. */
export function achievementDeltas(g: ChallengeGame): Map<string, number> {
  const deltas = new Map<string, number>()
  if (!g.qualifies) return deltas
  for (const [id, count] of Object.entries(counters)) {
    const def = achievement(id)
    if (!def || !modesOf(def).includes(g.mode)) continue
    const n = count(g)
    if (n > 0) deltas.set(id, n)
  }
  return deltas
}

/** The push promises the biggest tier first (the headline badge of the toast); ties keep the catalogue order. */
export function biggestTierFirst<T extends { tier: number }>(unlocked: T[]): T[] {
  return [...unlocked].sort((a, b) => b.tier - a.tier)
}
