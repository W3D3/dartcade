// A mission bot's aim: where to throw for what the active step needs next (shared/missions/steps.ts
// `needOf`), the way a good player plays each step type.
import type { Point } from '../session/types.js'
import type { Need } from '../shared/missions/steps.js'
import type { Target } from '../shared/missions/types.js'
import { aimById } from '../shared/coach/aims.js'
import { R } from '../shared/board.js'
import { BULL, pickTarget, pointFor } from './accuracy.js'
import { DARTS_PER_VISIT } from '../shared/darts.js'

const T20 = pointFor('T20')
// Off the board, for a visit that must score 0
const OFF_BOARD: Point = { x: 0, y: R.db * 1.3 }

// A target's bed: any segment of a number aims at its treble, where the segment is widest; a single
// at its inner single, the larger of the two
function targetPoint(target: Target): Point {
  if (target === 'B' || target === 'DB') return BULL
  if (target.startsWith('S')) {
    const aim = aimById(`SI${target.slice(1)}`)
    if (aim) return { x: aim.x, y: aim.y }
  }
  return pointFor(/^[DT]/.test(target) ? target : `T${target}`)
}

// A visit measured against the step: the darts to throw for it, or 'takeout' once the visit meets it
function visitAim(need: Extract<Need, { kind: 'visit' }>, thrown: number): Point | 'takeout' {
  const { compare, points, scored } = need
  const left = points - scored
  switch (compare) {
    case 'at_least':
      return T20
    // One low dart is the safest visit at most `points`
    case 'at_most':
      return thrown > 0 ? 'takeout' : points === 0 ? OFF_BOARD : pointFor('S1')
    case 'exactly':
      if (thrown > 0 && left <= 0) return 'takeout'
      return left === 0 ? OFF_BOARD : pickTarget(left, DARTS_PER_VISIT - thrown, 'straight')
    case 'not':
      return thrown > 0 && scored !== points ? 'takeout' : T20
  }
}

/** The point to throw at for `need`, with `thrown` darts of the visit thrown, or 'takeout' to end it. */
export function missionAim(need: Need, thrown: number): Point | 'takeout' {
  switch (need.kind) {
    case 'hit':
      return targetPoint(need.target)
    case 'marks':
      return need.number === 25 ? BULL : pointFor(`T${need.number}`)
    case 'finish':
      return pickTarget(need.left, DARTS_PER_VISIT - thrown, need.finish === 'single' ? 'straight' : need.finish)
    case 'points':
      return T20
    case 'visit':
      return visitAim(need, thrown)
  }
}
