// Checks a hole before it's played: readable errors instead of a broken simulation.
import { pointInPolygon, segmentsIntersect } from './geometry.js'
import { BALL_R, type Hole, type Pt } from './types.js'

/** mm across the outline either way: far above any real hole (the official ones are under 3.5 m),
 *  low enough that the 3D ground stays cheap to build. holeSchema caps the counts. */
const MAX_SPAN = 20_000
/** mm: a bridge's deck no higher than this, or its ramps get too steep to read. */
export const MAX_BRIDGE = 300
/** mm: no item wider than this. */
export const MAX_ITEM_WIDTH = 1000
/** mm: a bridge's ramp no longer than this. */
export const MAX_RAMP = 1500
/** Items on one hole, at most. */
export const MAX_ITEMS = 24

const finite = (pts: readonly Pt[]) => pts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))

export function crossesItself(poly: readonly Pt[]): boolean {
  const n = poly.length
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue // neighbours through the closing edge
      if (segmentsIntersect(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) return true
    }
  }
  return false
}

function checkPolygon(errors: string[], label: string, poly: readonly Pt[]): void {
  if (poly.length < 3) errors.push(`${label} needs at least 3 points`)
  else if (!finite(poly)) errors.push(`${label} has a non-finite number`)
  else if (crossesItself(poly)) errors.push(`${label} crosses itself`)
}

/** Everything wrong with the hole; empty when it can be played. */
export function validateHole(hole: Hole): string[] {
  const errors: string[] = []
  checkPolygon(errors, 'outline', hole.outline)
  const outlineOk = errors.length === 0
  const span = (k: 0 | 1) => Math.max(...hole.outline.map(p => p[k])) - Math.min(...hole.outline.map(p => p[k]))
  const spanOk = outlineOk && Math.max(span(0), span(1)) <= MAX_SPAN
  if (outlineOk && !spanOk) errors.push(`outline is more than ${MAX_SPAN / 1000} m across`)
  // An item's points must be on a valid outline's felt: that bounds its size by MAX_SPAN, so a saved
  // hole can't make every shot (or the checks at publish) build a huge mesh
  const inside = (p: Pt) => spanOk && pointInPolygon(p, hole.outline)
  if (!finite([hole.tee])) errors.push('tee has a non-finite number')
  else if (outlineOk && !pointInPolygon(hole.tee, hole.outline)) errors.push('tee is outside the outline')
  if (!finite([hole.cup.at])) errors.push('cup has a non-finite number')
  else if (outlineOk && !pointInPolygon(hole.cup.at, hole.outline)) errors.push('cup is outside the outline')
  if (!(hole.cup.r > BALL_R)) errors.push(`cup radius must be more than the ball's (${BALL_R} mm)`)
  if (!(hole.par >= 1)) errors.push('par must be at least 1')
  if (hole.shape) {
    const { corners, curves, circles } = hole.shape
    if (curves.length !== corners.length) errors.push('shape curves must match its corners')
    corners.forEach((p, i) => {
      if (!finite([p])) errors.push(`shape corner ${i + 1} must have finite numbers`)
    })
    curves.forEach((c, i) => {
      if (c && !finite([c.c1, c.c2])) errors.push(`curve ${i + 1} must have finite numbers`)
    })
    circles.forEach((c, i) => {
      if (!finite([c.center]) || !Number.isFinite(c.r)) errors.push(`circle ${i + 1} must have finite numbers`)
      if (!(c.r > 0)) errors.push(`circle ${i + 1} radius must be positive`)
    })
  }
  hole.walls.forEach((w, i) => {
    if (w.points.length < 2) errors.push(`wall ${i + 1} needs at least 2 points`)
    else if (!finite(w.points)) errors.push(`wall ${i + 1} has a non-finite number`)
    else if (w.thickness !== undefined && !(w.thickness > 0)) errors.push(`wall ${i + 1} thickness must be positive`)
  })
  hole.bumpers.forEach((b, i) => {
    if (!finite([b.at])) errors.push(`bumper ${i + 1} has a non-finite number`)
    if (!(b.r > 0)) errors.push(`bumper ${i + 1} radius must be positive`)
  })
  hole.slopes.forEach((s, i) => {
    const name = `slope ${i + 1}`
    if ('radial' in s) {
      const { center, radius, strength } = s.radial
      if (!finite([center, [radius, strength]])) errors.push(`${name} has a non-finite number`)
      else if (!(radius > 0)) errors.push(`${name} radius must be positive`)
    } else {
      const { from, to, width, strength } = s.bump
      if (!finite([from, to, [width, strength]])) errors.push(`${name} has a non-finite number`)
      else if (from[0] === to[0] && from[1] === to[1]) errors.push(`${name} ridge needs two different ends`)
      else if (!(width > 0)) errors.push(`${name} width must be positive`)
    }
  })
  ;(hole.terrain ?? []).forEach(({ mesa }, i) => {
    const name = `terrain ${i + 1}`
    if (!finite([mesa.from, mesa.to, [mesa.height, 0], [mesa.edges[0], mesa.edges[1]], [mesa.edges[2], mesa.edges[3]]]))
      errors.push(`${name} has a non-finite number`)
    else if (mesa.from[0] === mesa.to[0] || mesa.from[1] === mesa.to[1]) errors.push(`${name} needs an area`)
    else if (!mesa.edges.every(e => e > 0)) errors.push(`${name} edges must be positive`)
  })
  if ((hole.items ?? []).length > MAX_ITEMS) errors.push(`a hole can have at most ${MAX_ITEMS} items`)
  ;(hole.items ?? []).forEach(({ bridge: b }, i) => {
    const name = `item ${i + 1}`
    if (!finite([b.from, b.to, [b.width, b.height], [b.ramp, 0]])) errors.push(`${name} has a non-finite number`)
    else if (b.from[0] === b.to[0] && b.from[1] === b.to[1]) errors.push(`${name} needs two different ends`)
    else if (!inside(b.from) || !inside(b.to)) errors.push(`${name} must start and end inside the outline`)
    else if (!(b.width >= BALL_R * 3 && b.width <= MAX_ITEM_WIDTH))
      errors.push(`${name} width must be between ${Math.ceil(BALL_R * 3)} and ${MAX_ITEM_WIDTH} mm`)
    else if (!(b.height > 0 && b.height <= MAX_BRIDGE)) errors.push(`${name} height must be between 0 and ${MAX_BRIDGE} mm`)
    else if (!(b.ramp > 0 && b.ramp <= MAX_RAMP)) errors.push(`${name} ramps must be between 0 and ${MAX_RAMP} mm long`)
  })
  return errors
}
