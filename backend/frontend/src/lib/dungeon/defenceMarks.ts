// The battle board's weak / strong / immune marks for the front enemy: every board spot read through the
// engine's own `defenceMark` (shared/dungeon/defence.ts), so the board and the damage never disagree.
import { R, SEGS, segAngle } from '$shared/board'
import { DEFENCE_FACTOR, defenceMark, type DefenceMark } from '$shared/dungeon/defence'
import type { Defences } from '$shared/dungeon/content/types'
import type { Hit, Ring } from '$shared/dungeon/hit'
import { litPath } from './battle'

export type Mark = DefenceMark

/** A marked board area: the path to tint, and where its glyph sits (board units, r = 1 at the outer double wire). */
export type MarkedRegion = {
  key: string
  mark: Mark
  path: string
  glyph: { x: number; y: number; size: number } | null
  /** A number immune on all three rings: its label is dimmed (board units). */
  dim: { number: number; x: number; y: number } | null
}

const RINGS = ['single', 'double', 'treble'] as const
// The middle of each ring's band and the glyph's half-size there (the double and treble bands are thin)
const BAND = { single: [(R.tr + R.so) / 2, 0.05], double: [(R.so + R.db) / 2, 0.022], treble: [(R.si + R.tr) / 2, 0.022] } as const

const hit = (number: number, ring: Ring): Hit => ({ number, ring, score: 0 })

export function defenceRegions(d: Defences): MarkedRegion[] {
  const regions: MarkedRegion[] = []
  SEGS.forEach((number, i) => {
    const a = segAngle(i)
    const marks = RINGS.map(ring => defenceMark(d, hit(number, ring)))
    // A number marked the same on all three rings gets one glyph, on its wide single bed
    const whole = marks[0] !== null && marks.every(m => m === marks[0])
    RINGS.forEach((ring, k) => {
      const mark = marks[k]
      const path = litPath(number, ring)
      if (!mark || !path) return
      const [r, size] = BAND[ring]
      // Immune is the hatch alone, with the number dimmed: no glyph
      const glyph = mark === 'immune' || (whole && ring !== 'single') ? null : { x: r * Math.cos(a), y: -r * Math.sin(a), size }
      const dim = whole && mark === 'immune' && ring === 'single' ? { number, x: 1.06 * Math.cos(a), y: -1.06 * Math.sin(a) } : null
      regions.push({ key: `${number}-${ring}`, mark, path, glyph, dim })
    })
  })
  for (const ring of ['bull', 'bullseye'] as const) {
    const mark = defenceMark(d, hit(25, ring))
    const path = litPath(25, ring)
    if (!mark || !path) continue
    const glyph = mark === 'immune' ? null : { x: 0, y: ring === 'bull' ? -(R.bull25 + R.bull50) / 2 : 0, size: 0.02 }
    regions.push({ key: ring, mark, path, glyph, dim: null })
  }
  return regions
}

/** The legend's entries for the marks on the board: the word, the multiplier and the spots' words come from the engine's factors. */
export const MARK_FACTOR: Record<Mark, number> = {
  weak: DEFENCE_FACTOR.weakness,
  resist: DEFENCE_FACTOR.resist,
  immune: DEFENCE_FACTOR.immune,
}

/** The outline colour of the marks that have one (immune is the hatch). */
export const MARK_LINE = { weak: '#5bd37a', resist: '#6f9fd8' } as const
