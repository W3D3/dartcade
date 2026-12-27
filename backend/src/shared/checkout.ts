// Checkout suggestions: which darts finish the score left.
// Double out (the usual game) follows the checkout chart in checkoutTable.ts from 170 down to 41,
// and the usual ladder below that; straight and master out are computed.
import { CHECKOUTS } from './checkoutTable.js'

export type OutMode = 'straight' | 'double' | 'master'

/** The bull's scoring: the outer bull 25 and the inner 50, or both 50 (then no dart scores 25). */
export type BullValue = '25_50' | '50_50'

/** A player's checkout preferences (to be set in Settings). */
export type CheckoutPrefs = {
  /** The double they like to finish on (1–20, or 25 for the bull): where the table offers a route
   *  ending on it, that one; and set up below 41. null: the table's first route. */
  favouriteDouble: number | null
}

export const DEFAULT_CHECKOUT_PREFS: CheckoutPrefs = { favouriteDouble: null }

/** The darts to finish `remaining` with the darts left in the visit, or null when it can't be done. */
export function checkoutHint(
  remaining: number,
  outMode: OutMode = 'double',
  dartsLeft = 3,
  prefs: CheckoutPrefs = DEFAULT_CHECKOUT_PREFS,
  bullValue: BullValue = '25_50',
): string[] | null {
  // Three darts finish 170 on a double, 180 (T20 T20 T20) when any dart may finish
  if (remaining < 1 || remaining > (outMode === 'double' ? 170 : 180) || dartsLeft < 1) return null
  const n = Math.min(dartsLeft, 3)
  return outMode === 'double' ? doubleOutHint(remaining, n, prefs, bullValue) : computedHint(remaining, outMode, n, bullValue)
}

/** A seat's in and out rules, and whether its in rule is met yet. */
export type FinishRules = { inMode: OutMode; outMode: OutMode; opened: boolean; bullValue?: BullValue }

/** The darts to finish `remaining` with the darts left: the checkout hint once opened. Before that, a
 *  dart that meets the in rule comes first (it scores, and may finish on its own), the fewest darts
 *  overall, the highest double first, then the bull. */
export function finishRoute(remaining: number, dartsLeft: number, r: FinishRules, prefs?: CheckoutPrefs): string[] | null {
  if (r.opened || r.inMode === 'straight') return checkoutHint(remaining, r.outMode, dartsLeft, prefs, r.bullValue)
  if (dartsLeft < 1) return null
  const n = Math.min(dartsLeft, 3)
  const openers = [...Array.from({ length: 20 }, (_, k) => `D${20 - k}`), 'Bull']
  if (r.inMode === 'master') openers.push(...Array.from({ length: 20 }, (_, k) => `T${20 - k}`))
  const routes = openers.map(o => {
    const rest = remaining - dartScore(o)
    if (rest === 0) return r.outMode === 'double' && o.startsWith('T') ? null : [o]
    const tail = rest > 0 ? checkoutHint(rest, r.outMode, n - 1, prefs, r.bullValue) : null
    return tail ? [o, ...tail] : null
  })
  return routes.reduce<string[] | null>((best, route) => (route && (!best || route.length < best.length) ? route : best), null)
}

/** A dart to set a finish up: what to hit, and the score it leaves (null: nothing a finish can follow). */
export type SetupTip = { label: string; leaves: number | null }

/** Straight and master out: the next dart when no finish fits the darts left, taken from the route
 *  three darts would play, and the score it leaves. Double out has the coach's setup tip (coach/setup.ts). */
export function setupHint(
  remaining: number,
  outMode: 'straight' | 'master',
  dartsLeft: number,
  bullValue: BullValue = '25_50',
): SetupTip | null {
  if (checkoutHint(remaining, outMode, dartsLeft, undefined, bullValue)) return null
  const first = checkoutHint(remaining, outMode, 3, undefined, bullValue)?.at(0)
  if (!first || dartsLeft < 1) return null
  return { label: first, leaves: remaining - dartScore(first) }
}

const dartScore = (label: string) => {
  if (label === 'Bull') return 50
  if (label === '25') return 25
  return Number(label.slice(1)) * (label.startsWith('T') ? 3 : label.startsWith('D') ? 2 : 1)
}

/** Whether `remaining` can be finished in one visit (three darts) under the out mode. */
export function canCheckOut(remaining: number, outMode: OutMode = 'double'): boolean {
  return checkoutHint(remaining, outMode, 3) !== null
}

const finishingLabel = (d: number) => (d === 25 ? 'Bull' : `D${d}`)

/** One dart that finishes it on a double (or the bull), if any. */
const directDouble = (remaining: number) =>
  remaining === 50 ? 'Bull' : remaining % 2 === 0 && remaining <= 40 ? `D${remaining / 2}` : null

function doubleOutHint(remaining: number, n: number, prefs: CheckoutPrefs, bullValue: BullValue): string[] | null {
  const direct = directDouble(remaining)
  if (n === 1) return direct ? [direct] : null

  const entry = remaining in CHECKOUTS ? CHECKOUTS[remaining] : null
  if (entry) {
    // What fits the darts left, and is no longer than the table's first route (the fewest darts)
    // The chart's outer bull set-ups ('25') don't exist when the whole bull scores 50
    const routes = bullValue === '50_50' ? entry.routes.filter(r => !r.includes('25')) : entry.routes
    const first = routes.at(0)
    const fits = first ? routes.filter(r => r.length <= Math.min(n, first.length)) : []
    const fav = prefs.favouriteDouble === null ? null : finishingLabel(prefs.favouriteDouble)
    return fits.find(r => r.at(-1) === fav) ?? fits.at(0) ?? computedHint(remaining, 'double', n, bullValue)
  }
  // Above 40 and not in the table: no three-dart finish (169, 168, 166, …)
  if (remaining > 40) return null
  if (direct) return [direct]
  // An odd score: a single to leave a double, the favourite first, then halving down from D16
  const ladder = [...(prefs.favouriteDouble !== null && prefs.favouriteDouble <= 20 ? [prefs.favouriteDouble] : []), 16, 8, 4, 2, 1]
  for (const d of ladder) {
    const single = remaining - 2 * d
    if (single >= 1 && single <= 20) return [`S${single}`, `D${d}`]
  }
  return null
}

// Straight and master out (and a double-out fallback): the easiest finishing dart, after the
// fewest darts that set it up.
function computedHint(remaining: number, outMode: OutMode, n: number, bullValue: BullValue): string[] | null {
  const outerBull = bullValue === '25_50'
  // Valid finishing darts; the easiest dart wins a total (a single before a double before a triple)
  const finishMap = new Map<number, string>()
  const add = (v: number, l: string) => {
    if (!finishMap.has(v)) finishMap.set(v, l)
  }
  if (outMode === 'straight') {
    for (let k = 20; k >= 1; k--) add(k, `S${k}`)
    if (outerBull) add(25, '25')
  }
  for (let k = 20; k >= 1; k--) add(2 * k, `D${k}`)
  add(50, 'Bull')
  if (outMode !== 'double') for (let k = 20; k >= 1; k--) add(3 * k, `T${k}`)

  // 1-dart finish
  const one = finishMap.get(remaining)
  if (n >= 1 && one) return [one]

  // Scoring darts (preferred order: triples high→low skipping T1, then singles, then bull)
  // T1 omitted: S3 scores the same and is always the saner suggestion
  const scoring: { l: string; v: number }[] = []
  for (let k = 20; k >= 2; k--) scoring.push({ l: `T${k}`, v: 3 * k })
  for (let k = 20; k >= 1; k--) scoring.push({ l: `S${k}`, v: k })
  if (outerBull) scoring.push({ l: '25', v: 25 })
  scoring.push({ l: 'Bull', v: 50 })

  // 2-dart finish
  if (n >= 2) {
    for (const d of scoring) {
      const rest = remaining - d.v
      const fin = finishMap.get(rest)
      if (rest >= 1 && fin) return [d.l, fin]
    }
  }

  // 3-dart finish
  if (n >= 3) {
    for (const d1 of scoring) {
      const r1 = remaining - d1.v
      if (r1 < 2) continue
      for (const d2 of scoring) {
        const r2 = r1 - d2.v
        const fin = finishMap.get(r2)
        if (r2 >= 1 && fin) return [d1.l, d2.l, fin]
      }
    }
  }

  return null
}
