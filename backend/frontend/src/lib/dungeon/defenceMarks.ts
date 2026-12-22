// The battle board's weak / strong / immune marks for the front enemy: every board spot read through the
// engine's own `defenceMark` (shared/dungeon/defence.ts), so the board and the damage never disagree.
import { HALF, R, SEGS, segAngle } from '$shared/board'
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
  /** The region's border as separate edges, keyed by where they lie, so neighbours share a key. */
  edges: Edge[]
}

/** One piece of a border: a wire between two numbers or an arc of one ring, keyed by its place on the board. */
export type Edge = { key: string; d: string }

const pt = (r: number, a: number) => `${r * Math.cos(a)} ${-r * Math.sin(a)}`
// Boundary b is the wire on the left of segment b (counter-clockwise side), at segAngle(b) + HALF
const radial = (b: number, r1: number, r2: number): Edge => {
  const a = segAngle(b) + HALF
  return { key: `w${b % 20}:${r1}:${r2}`, d: `M${pt(r1, a)} L${pt(r2, a)}` }
}
const arc = (i: number, r: number): Edge => {
  const a = segAngle(i)
  return { key: `a${i}:${r}`, d: `M${pt(r, a + HALF)} A${r} ${r} 0 0 1 ${pt(r, a - HALF)}` }
}
const wedgeEdges = (i: number, r1: number, r2: number): Edge[] => [radial(i, r1, r2), radial(i + 1, r1, r2), arc(i, r1), arc(i, r2)]
const BEDS = {
  treble: [[R.si, R.tr]],
  double: [[R.so, R.db]],
  single: [
    [R.bull25, R.si],
    [R.tr, R.so],
  ],
} as const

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
      const edges = BEDS[ring].flatMap(([r1, r2]) => wedgeEdges(i, r1, r2))
      regions.push({ key: `${number}-${ring}`, mark, path, glyph, dim, edges })
    })
  })
  for (const ring of ['bull', 'bullseye'] as const) {
    const mark = defenceMark(d, hit(25, ring))
    const path = litPath(25, ring)
    if (!mark || !path) continue
    const glyph = mark === 'immune' ? null : { x: 0, y: ring === 'bull' ? -(R.bull25 + R.bull50) / 2 : 0, size: 0.02 }
    const r = ring === 'bull' ? R.bull25 : R.bull50
    regions.push({ key: ring, mark, path, glyph, dim: null, edges: SEGS.map((_, i) => arc(i, r)) })
  }
  return regions
}

/**
 * Each outlined mark's border as one path, every edge drawn once: two marked neighbours share their wire
 * instead of doubling it. An edge between a weak and a strong spot goes to the one listed first (weak).
 */
export function markOutlines(regions: readonly MarkedRegion[]): { mark: keyof typeof MARK_LINE; d: string }[] {
  const seen = new Set<string>()
  return OUTLINED.flatMap(mark => {
    const edges = regions.filter(r => r.mark === mark).flatMap(r => r.edges.filter(e => !seen.has(e.key) && seen.add(e.key)))
    return edges.length ? [{ mark, d: edges.map(e => e.d).join(' ') }] : []
  })
}

/** The legend's entries for the marks on the board: the word, the multiplier and the spots' words come from the engine's factors. */
export const MARK_FACTOR: Record<Mark, number> = {
  weak: DEFENCE_FACTOR.weakness,
  resist: DEFENCE_FACTOR.resist,
  immune: DEFENCE_FACTOR.immune,
}

/** The outline colour of the marks that have one (immune is the hatch). */
export const MARK_LINE = { weak: '#5bd37a', resist: '#6f9fd8' } as const
const OUTLINED = ['weak', 'resist'] as const satisfies readonly (keyof typeof MARK_LINE)[]
