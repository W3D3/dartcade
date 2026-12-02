// The pixel effects the battle plays (pixelfx, copied in ./pixelfx): which effect each kind is, with
// its palette, and how far above its origin its middle is (its own `height`), in effect pixels. A
// `body` effect is drawn on the target's own sprite (spriteActor): Burn licks it with flames, Chill
// frosts it over; it plays `body` seconds, then fades.
import { PAL, bluntHit, burning, critHit, frozen, type FxModule } from './pixelfx'
import type { SpriteActor } from './spriteActor'

/** What a beat plays on its target: a dart's hit, a big or killing hit, Chill and Burn applied, Burn ticking in the enemies' turn, block gained. */
export type FxKind = 'hit' | 'crit' | 'chill' | 'burn' | 'scorch' | 'block'

/** What the animation lab can vary on an effect; the game plays the defaults. */
export type FxOptions = { palette?: string[]; seed?: number; flip?: boolean }

/** An effect on enemy `uid` or hero `seat`; a new `id` fires it again. */
export type FxCue = { kind: FxKind; at: { enemy: string } | { hero: number }; id: number; opts?: FxOptions }

/** An effect at (x, y), in CSS pixels from the effect layer's top left: its middle, or a body effect's feet with the sprite as `actor`. */
export type FxShot = { kind: FxKind; x: number; y: number; id: number; actor?: SpriteActor; opts?: FxOptions }

export const FX: Record<FxKind, { mod: FxModule; lift: number; palette?: string[]; light?: number; body?: number }> = {
  hit: { mod: bluntHit, lift: 22 },
  crit: { mod: critHit, lift: 26 },
  chill: { mod: frozen, lift: 0, body: 0.9 },
  burn: { mod: burning, lift: 0, body: 0.7 },
  scorch: { mod: burning, lift: 0, body: 0.25, light: 0.4 },
  block: { mod: bluntHit, lift: 22, palette: PAL.water },
}

let cues = 0
/** A fresh cue id: every source of cues on one stage counts from here, so the newest is the highest. */
export const nextCueId = (): number => ++cues

let motionOverride: boolean | null = null

/** The animation lab forces reduced motion on or off for the script paths (null: the browser's setting). */
export const forceReducedMotion = (v: boolean | null): void => void (motionOverride = v)

/** Reduced motion asked for: no effects, the darts show their result at once. */
export const reducedMotion = (): boolean =>
  motionOverride ?? (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
