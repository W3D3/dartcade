// A zone: a strip of different felt, flat on the ground, no solid shape. A speed pad pushes the
// ball along it, sand slows it hard, ice hardly at all; only while the ball rolls on the felt there.
import { BALL_R, type Hole, type Pt, type Zone } from '../../types.js'
import { heightAt } from '../ground.js'
import type { Feel, ItemShape } from '../items.js'
import { alongStrip, axis, len0, stripCorners } from './strip.js'

/** How each surface feels: friction as a share of the felt's, a speed pad's push, mm/s² (the felt's
 *  friction is 1200, so a pad speeds a ball rolling with it and turns one rolling against it). */
export const ZONE_FEEL = { sand: 4, ice: 0.25, boost: 1, push: 3000 } as const

export function zoneShape(hole: Hole, zone: Zone): ItemShape {
  const { ux, uy } = len0(axis(zone))
  const feel: Feel =
    zone.surface === 'boost'
      ? { friction: ZONE_FEEL.boost, push: [ux * ZONE_FEEL.push, uy * ZONE_FEEL.push] satisfies Pt }
      : { friction: ZONE_FEEL[zone.surface], push: null }
  return {
    top: () => null,
    footprint: [stripCorners(zone)],
    warp: () => null,
    rails: [],
    build: () => {},
    // On the felt only: not for a ball on a bridge over it
    feel: (p, z) => (alongStrip(zone, p) !== null && z - BALL_R - heightAt(hole, p) < 2 ? feel : null),
  }
}
