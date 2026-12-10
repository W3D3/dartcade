// Higher Lower's aim: where a good player throws so the visit ends over the high bar or under the
// low one. An expected-value search over the coach's landing table (a world-class grouping), in
// which a dart off the board is a miss and costs the life.
import type { Point } from '../session/types.js'
import { AIMS } from '../shared/coach/aims.js'
import { safeHigh, safeLow } from '../shared/hilo.js'
import { setupModel } from './setupModel.js'

export type Bars = { high: number; low: number; t1Zero: boolean; matchExtremes: boolean }

// Per bar position, the chance from (total, darts left): the bars stay put within a visit, and a
// life lost puts them back where they started, so the same few positions come up again and again
const chances = new Map<string, Map<number, number>>()
const KEPT = 64

function chancesAt(bars: Bars): Map<number, number> {
  const key = `${bars.high}:${bars.low}:${bars.t1Zero}:${bars.matchExtremes}`
  let memo = chances.get(key)
  if (!memo) {
    if (chances.size >= KEPT) chances.delete(chances.keys().next().value ?? '')
    memo = new Map()
    chances.set(key, memo)
  }
  return memo
}

/** The aim with the best chance to clear a bar from `total` with `darts` left. */
export function hiloAim(bars: Bars, total: number, darts: number): Point {
  const { landing } = setupModel()
  const { high, low, t1Zero, matchExtremes } = bars
  const memo = chancesAt(bars)
  const aimChance = (aim: number, from: number, left: number): number =>
    landing[aim].reduce(
      (sum, [name, points, , p]) => (name === 'Miss' ? sum : sum + p * chance(from + (t1Zero && name === 'T1' ? 0 : points), left - 1)),
      0,
    )
  const chance = (from: number, left: number): number => {
    if (safeHigh(from, high, matchExtremes)) return 1
    if (left === 0) return safeLow(from, low, matchExtremes) ? 1 : 0
    const key = from * 4 + left
    let v = memo.get(key)
    if (v === undefined) {
      v = 0
      for (let a = 0; a < landing.length; a++) v = Math.max(v, aimChance(a, from, left))
      memo.set(key, v)
    }
    return v
  }
  let best = 0
  let bestChance = -1
  for (let a = 0; a < landing.length; a++) {
    const c = aimChance(a, total, darts)
    if (c > bestChance) [best, bestChance] = [a, c]
  }
  return { x: AIMS[best].x, y: AIMS[best].y }
}
