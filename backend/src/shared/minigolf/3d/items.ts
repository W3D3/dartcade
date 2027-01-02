// Course pieces built on top of the ground. Each kind (items/) describes itself as an ItemShape:
// the top a ball rolls on, its solid shape as triangles, which the physics and the 3D view both
// use (what is drawn is what the ball meets), its rails (blocks, like the walls) and its footprint
// from above. Arithmetic and sqrt only, like geometry.ts, so every engine builds the same shapes.
import type { Hole, Item, Pt } from '../types.js'
import { heightAt, type Mesh } from './ground.js'
import { bridgeShape } from './items/bridge.js'
import { loopShape } from './items/loop.js'

/** A rail block standing on an item: the segment ab (mm), `thickness` thick, from height lo up to hi. */
export type ItemRail = { a: Pt; b: Pt; lo: number; hi: number; thickness: number }

export interface ItemShape {
  /** The top a ball rolls on over p, mm, or null where the item has no top under the ball. */
  top(p: Pt): number | null
  /** Appends its triangles (x, y up, z: ground.ts's layout) to `pos` and `indices`. */
  build(pos: number[], indices: number[]): void
  rails: ItemRail[]
  /** Seen from above: for picking, drawing and the checks. */
  footprint: Pt[]
}

/** The one place that tells the kinds apart. */
export function shapeOf(hole: Hole, item: Item): ItemShape {
  return 'bridge' in item ? bridgeShape(hole, item.bridge) : loopShape(hole, item.loop)
}

// Built once per hole (holes are values, never changed in place): surfaceAt runs every physics step
const cache = new WeakMap<Hole, ItemShape[]>()
function shapes(hole: Hole): ItemShape[] {
  let s = cache.get(hole)
  if (!s) cache.set(hole, (s = (hole.items ?? []).map(it => shapeOf(hole, it))))
  return s
}

/** What a ball whose centre is at height z rolls on at p: the highest of the ground and the items'
 *  tops below its centre (so a ball under a bridge rolls on the ground, one on it on the deck). */
export function surfaceAt(hole: Hole, p: Pt, z: number): number {
  let h = heightAt(hole, p)
  for (const shape of shapes(hole)) {
    const top = shape.top(p)
    if (top !== null && top <= z && top > h) h = top
  }
  return h
}

/** Every item's triangles in one mesh, as ground.ts's meshes are. */
export function itemMesh(hole: Hole): Mesh {
  const pos: number[] = []
  const indices: number[] = []
  for (const s of shapes(hole)) s.build(pos, indices)
  return { positions: Float32Array.from(pos), indices: Uint32Array.from(indices) }
}

export const itemRails = (hole: Hole): ItemRail[] => shapes(hole).flatMap(s => s.rails)
