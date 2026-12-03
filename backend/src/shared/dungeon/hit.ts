// A dart as Dungeon reads it, and the board geometry its rules use (sides for the vote, the opposite
// and the clockwise neighbour of a number).
import { R, SEGS, segAngle } from '../board.js'

/** Where a dart landed: `bull` is the outer bull (25), `bullseye` the inner one (50). */
export type Ring = 'single' | 'double' | 'treble' | 'bull' | 'bullseye' | 'miss'

/** A spot on the board in board units (r = 1 at the outer double wire, y up). */
export type Pt = { x: number; y: number }

/** A dart: the number (1-20, 25 for either bull, 0 for a miss), its ring, its board score and, when the board saw it, where it landed. */
export type Hit = { number: number; ring: Ring; score: number; at?: Pt }

export const MISS: Hit = { number: 0, ring: 'miss', score: 0 }

/** The hit of a dart as the board (or the keypad) reports its segment. */
export function hitOf(segment: { number: number; multiplier: number; bed: string }, at?: Pt): Hit {
  const hit = segmentHit(segment)
  return at && hit.ring !== 'miss' ? { ...hit, at } : hit
}

function segmentHit(segment: { number: number; multiplier: number; bed: string }): Hit {
  if (segment.bed === 'Outside' || segment.multiplier === 0) return MISS
  if (segment.number === 50) return { number: 25, ring: 'bullseye', score: 50 }
  if (segment.number === 25)
    return segment.multiplier === 2 ? { number: 25, ring: 'bullseye', score: 50 } : { number: 25, ring: 'bull', score: 25 }
  const ring: Ring = segment.multiplier === 3 ? 'treble' : segment.multiplier === 2 ? 'double' : 'single'
  return { number: segment.number, ring, score: segment.number * segment.multiplier }
}

export type Side = 'left' | 'right'

const LEFT = new Set([19, 7, 16, 8, 11, 14, 9, 12, 5])
const RIGHT = new Set([1, 18, 4, 13, 6, 10, 15, 2, 17])

/** The half of the board a hit votes for: its number's half, else (20, 3, the bull) the side of the axis it landed on; on the axis itself counts right; a miss and a dart with no position there vote for neither. */
export function sideOf(hit: Hit): Side | null {
  if (LEFT.has(hit.number)) return 'left'
  if (RIGHT.has(hit.number)) return 'right'
  if (hit.ring === 'miss' || !hit.at) return null
  return hit.at.x < 0 ? 'left' : 'right'
}

// Where a dart with no position counts as landed: the middle of its ring (a single's whole width), at its number's angle
const RING_RADIUS = {
  bullseye: R.bull50 / 2,
  bull: (R.bull50 + R.bull25) / 2,
  single: (R.bull25 + R.so) / 2,
  treble: (R.si + R.tr) / 2,
  double: (R.so + R.db) / 2,
  miss: 1.1,
} as const satisfies Record<Ring, number>

/** The dart's board position: where the board saw it, else the middle of its ring and number. */
export function pointOf(hit: Hit): Pt {
  if (hit.at) return hit.at
  const r = RING_RADIUS[hit.ring]
  const i = SEGS.indexOf(hit.number)
  if (i < 0 || hit.ring === 'bull' || hit.ring === 'bullseye') return { x: 0, y: -r }
  return { x: r * Math.cos(segAngle(i)), y: r * Math.sin(segAngle(i)) }
}

/** How far the dart is from the bull's centre, in board units (the inner bull's wire is 0.037, the double's 1). */
export const bullDistance = (hit: Hit): number => Math.hypot(pointOf(hit).x, pointOf(hit).y)

const at = (n: number) => SEGS.indexOf(n)

/** The number half a turn away (20 and 3); null for the bull and a miss. */
export const opposite = (n: number): number | null => (at(n) < 0 ? null : SEGS[(at(n) + 10) % 20])

/** The next number clockwise (20 to 1); null for the bull and a miss. */
export const clockwise = (n: number): number | null => (at(n) < 0 ? null : SEGS[(at(n) + 1) % 20])

/** A board spot an enemy is weak to, resists or is immune to: a number, or a ring of any number. */
export type Spot = { number: number } | { ring: Exclude<Ring, 'miss'> }

/** Whether the hit lands on the spot (`bull` covers both bulls). */
export function onSpot(hit: Hit, spot: Spot): boolean {
  if (hit.ring === 'miss') return false
  if ('number' in spot) return hit.number === spot.number
  return spot.ring === 'bull' ? hit.number === 25 : hit.ring === spot.ring
}
