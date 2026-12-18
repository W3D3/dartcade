// Where the coach board draws each dart's name tag: the first spot around its pin that covers no
// pin, other tag or miss label, with a thin leader line back to the pin when it had to move away.
// The pins never move: a pin sits where its dart landed (or at its bed's centre without a
// position), so a tight group may overlap and the tags tell its darts apart.
import { BOARD_VIEW_HALF } from '$lib/details/heatmap'
import { PIN, TAG, tagWidth, type Box } from './boardMarks'

export type PinIn = { x: number; y: number; name: string }
/** `lead`: where a thin line from the pin meets its tag, when the tag had to move away from it */
export type TagOut = { tag: Box; lead: { x: number; y: number } | null }

/** Everything the placement depends on; a caller with another board or tag size passes its own */
export type LayoutConfig = {
  /** Half the width of the box the tags should stay inside */
  view: number
  /** The pin's clearance (the largest one, the selected) */
  pinRadius: number
  tagHeight: number
  /** The closest a tag sits to its pin's centre, and how much further out each next ring lies */
  gap: number
  ringStep: number
  /** How many rings of spots to try */
  rings: number
  /** The cost of a tag's area outside `view`, per unit of area, against one covered unit */
  outsideWeight: number
}

export const DEFAULT_LAYOUT: LayoutConfig = {
  view: BOARD_VIEW_HALF,
  pinRadius: PIN.selectedRadius,
  tagHeight: TAG.height,
  gap: PIN.selectedRadius + 2 * TAG.stroke,
  ringStep: TAG.height * 0.75,
  rings: 4,
  outsideWeight: 4,
}

type Side = 'near' | 'far'
type Row = 'up' | 'mid' | 'down'
/** The spots of a ring, best first: above the pin on the roomier side, then the other side, then
 *  below, then beside it. `near` is the side with room for the tag inside the view. */
const SPOTS: readonly { side: Side; row: Row }[] = [
  { side: 'near', row: 'up' },
  { side: 'far', row: 'up' },
  { side: 'near', row: 'down' },
  { side: 'far', row: 'down' },
  { side: 'near', row: 'mid' },
  { side: 'far', row: 'mid' },
]

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

const outside = (b: Box, view: number) => b.w * b.h - overlap(b, { x: -view, y: -view, w: 2 * view, h: 2 * view })

/** The spots a tag may take around a pin at (x, y), best first */
function candidates({ x, y, name }: PinIn, c: LayoutConfig): Box[] {
  const w = tagWidth(name)
  return Array.from({ length: c.rings }, (_, ring) => {
    const off = c.gap + ring * c.ringStep
    const rightRoom = x + off + w <= c.view
    const edge = (side: Side) => ((side === 'near') === rightRoom ? x + off : x - off - w)
    const centre = (row: Row) => (row === 'up' ? y - off : row === 'down' ? y + off : y)
    return SPOTS.map(s => ({ x: edge(s.side), y: centre(s.row) - c.tagHeight / 2, w, h: c.tagHeight }))
  }).flat()
}

const nearestOf = (b: Box, x: number, y: number) => ({
  x: Math.min(Math.max(x, b.x), b.x + b.w),
  y: Math.min(Math.max(y, b.y), b.y + b.h),
})

/** Lays out a visit's name tags, index for index with `pins`. `avoid` holds what's already drawn
 *  (miss labels); `first` is the pin whose tag picks its spot first (the selected dart). */
export function layoutTags(
  pins: PinIn[],
  { avoid = [], first = null, config = DEFAULT_LAYOUT }: { avoid?: Box[]; first?: number | null; config?: LayoutConfig } = {},
): TagOut[] {
  const r = config.pinRadius
  const taken = [...avoid, ...pins.map(p => ({ x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r }))]
  const order = pins.map((_, i) => i)
  if (first !== null) order.sort((a, b) => Number(b === first) - Number(a === first) || a - b)
  const tags: Box[] = []
  for (const i of order) {
    const spots = candidates(pins[i], config)
    let best = spots[0]
    let bestCost = Infinity
    for (const c of spots) {
      const cost = taken.reduce((s, b) => s + overlap(c, b), 0) + config.outsideWeight * outside(c, config.view)
      if (cost < bestCost) {
        best = c
        bestCost = cost
      }
      if (cost === 0) break
    }
    tags[i] = best
    taken.push(best)
  }
  return pins.map((p, i) => {
    const end = nearestOf(tags[i], p.x, p.y)
    return { tag: tags[i], lead: Math.hypot(end.x - p.x, end.y - p.y) > config.gap + r ? end : null }
  })
}

export const boxesOverlap = (a: Box, b: Box) => overlap(a, b) > 0
