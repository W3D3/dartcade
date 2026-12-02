// A Dungeon sprite as a pixelfx actor (the body a status effect draws on), at `k` effect pixels per
// sprite pixel: the battle's sprites are drawn at 3.5 or 7 screen pixels per sprite pixel and the
// effect layer at 2, so `k` may be fractional and each effect pixel takes the sprite pixel under it.
// Feet at (0, 0), facing as drawn (`flip`: the enemies face left).
import type { Sprite } from '../sprites'
import { hex } from './pixelfx'

export type SpriteActor = {
  mask: { w: number; h: number; data: Uint8Array }
  pixels: Uint32Array
  x: number
  y: number
  w: number
  h: number
  k: 2
  head: [number, number]
  chest: [number, number]
}

const made = new Map<string, SpriteActor>()

export function spriteActor(key: string, sprite: Sprite, k: number, flip: boolean): SpriteActor {
  const id = `${key}:${k.toFixed(3)}:${flip}`
  const hit = made.get(id)
  if (hit) return hit
  const w = Math.max(1, Math.round(sprite.w * k))
  const h = Math.max(1, Math.round(sprite.h * k))
  const data = new Uint8Array(w * h)
  const pixels = new Uint32Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sx = Math.min(sprite.w - 1, Math.floor(((flip ? w - 1 - x : x) + 0.5) / k))
      const ch = sprite.rows[Math.min(sprite.h - 1, Math.floor((y + 0.5) / k))]?.[sx] ?? '.'
      if (ch === '.') continue
      data[y * w + x] = 1
      pixels[y * w + x] = hex(sprite.palette[Number(ch)] ?? '#000000')
    }
  const x0 = -Math.floor(w / 2)
  const actor: SpriteActor = { mask: { w, h, data }, pixels, x: x0, y: -h, w, h, k: 2, head: [0, -h], chest: [0, -Math.round(h / 2)] }
  made.set(id, actor)
  return actor
}

/** Screen pixels per effect pixel on the battle's effect layer (FxLayer). */
export const FX_SCALE = 2
