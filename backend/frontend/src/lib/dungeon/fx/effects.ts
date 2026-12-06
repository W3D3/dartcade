// The pixel effects the battle plays (pixelfx, copied in ./pixelfx): which effect each kind is, and how
// it sits on its target. `lift`: effect pixels from its origin up to its middle, for one centred on a
// sprite's middle; `feet`: its origin is the target's feet instead (the melee swings, the slam, the
// effects drawn on the body). `flip` faces it left (towards the party). `body` draws it on the target's
// own sprite (spriteActor): Burn licks it with flames, Chill frosts it over. `dx` moves it right, in
// effect pixels (a swing drawn in front of its fighter, centred on the hero it hits). `stop`: seconds it plays
// before it fades (a loop, or a long one-shot cut short).
import {
  PAL,
  bluntHit,
  burning,
  critHit,
  doubleSlash,
  frozen,
  groundSlam,
  lifeSteal,
  poof,
  shieldBlock,
  spellCharge,
  stunned,
  swordSlash,
  thrust,
  type FxModule,
} from './pixelfx'
import type { SpriteActor } from './spriteActor'

/**
 * What a beat plays: a dart's hit, a big or killing hit, Chill and Burn applied, Burn ticking, block
 * gained; and the enemies' attacks (lib/dungeon/attackFx.ts): a slash, a goo splat, a soul drain, a
 * raised shield, a heavy cleave, gathering power, a slam across the floor; the Warden's bone jab, its
 * stone skin and the bone-white burst a summoned skeleton rises from; stars round a stunned enemy's head.
 */
export type FxKind =
  | 'hit'
  | 'crit'
  | 'chill'
  | 'burn'
  | 'scorch'
  | 'block'
  | 'slash'
  | 'goo'
  | 'drain'
  | 'shield'
  | 'cleave'
  | 'charge'
  | 'shockwave'
  | 'jab'
  | 'stone'
  | 'bones'
  | 'stun'

/** What the animation lab can vary on an effect; the game plays the defaults. */
export type FxOptions = { palette?: string[]; seed?: number; flip?: boolean }

/** An effect on enemy `uid`, hero `seat` or the party's floor; a new `id` fires it again. */
export type FxCue = { kind: FxKind; at: { enemy: string } | { hero: number } | { floor: true }; id: number; opts?: FxOptions }

/** An effect at (x, y), in CSS pixels from the effect layer's top left: its middle, or its feet, with the sprite as `actor` for a body effect. */
export type FxShot = { kind: FxKind; x: number; y: number; id: number; actor?: SpriteActor; opts?: FxOptions }

export type FxSpec = {
  mod: FxModule
  lift?: number
  feet?: true
  flip?: true
  dx?: number
  body?: true
  stop?: number
  palette?: string[]
  light?: number
}

export const FX: Record<FxKind, FxSpec> = {
  hit: { mod: bluntHit, lift: 22 },
  crit: { mod: critHit, lift: 26 },
  chill: { mod: frozen, feet: true, body: true, stop: 0.9 },
  burn: { mod: burning, feet: true, body: true, stop: 0.7 },
  scorch: { mod: burning, feet: true, body: true, stop: 0.25, light: 0.4 },
  block: { mod: bluntHit, lift: 22, palette: PAL.water },
  slash: { mod: swordSlash, feet: true, flip: true, dx: 30, palette: PAL.bone },
  goo: { mod: bluntHit, lift: 22, palette: PAL.poison },
  drain: { mod: lifeSteal, feet: true, flip: true, palette: PAL.arcane, stop: 1.1 },
  shield: { mod: shieldBlock, feet: true, flip: true, body: true },
  cleave: { mod: doubleSlash, feet: true, flip: true, dx: 30 },
  charge: { mod: spellCharge, feet: true, flip: true, body: true, stop: 1 },
  shockwave: { mod: groundSlam, feet: true, stop: 1.2 },
  jab: { mod: thrust, feet: true, flip: true, dx: 30, palette: PAL.bone },
  stone: { mod: shieldBlock, feet: true, flip: true, body: true, palette: PAL.stone },
  bones: { mod: poof, feet: true, palette: PAL.bone },
  stun: { mod: stunned, feet: true, body: true, stop: 1.6 },
}

/** How long an effect plays until it is gone, in ms: a looping or long one is stopped after `stop` seconds, then fades (pixelfx's 0.3 s). */
export function fxMs(kind: FxKind): number {
  const { mod, stop } = FX[kind]
  return stop === undefined ? mod.meta.duration * 1000 + 100 : stop * 1000 + 400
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
