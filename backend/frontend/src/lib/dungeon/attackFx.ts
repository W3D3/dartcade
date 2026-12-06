// How each enemy action looks in the enemies' turn, by the intent's stable id (content/enemies.ts): the
// pixel effect and where it plays (on each hero it hits, on the enemy itself, across the party's
// floor, on the enemy it summoned), how the enemy moves, and how the heroes take it (screen shake 0-3, hit-stop, a flinch). An
// intent without an entry of its own is 'default': a lunge and a plain hit. A new intent fails the
// typecheck until it is listed here (docs/adding-a-dungeon-artifact.md).
import type { IntentId } from '$shared/dungeon/content/enemies'
import type { FxKind } from './fx/effects'

export type EnemyAnim = 'lunge' | 'jump' | 'rear' | 'glow' | 'rise'

export type AttackFx = {
  kind: 'melee' | 'projectile' | 'slam' | 'self' | 'charge' | 'aoe' | 'summon'
  effect: FxKind
  at: 'hero' | 'enemy' | 'floor' | 'summoned'
  enemyAnim: EnemyAnim
  react: { shake: 0 | 1 | 2 | 3; hitStopMs: number; flinch: boolean }
}

export const DEFAULT_ATTACK: AttackFx = {
  kind: 'melee',
  effect: 'hit',
  at: 'hero',
  enemyAnim: 'lunge',
  react: { shake: 1, hitStopMs: 60, flinch: true },
}

export const ATTACK_FX: Record<IntentId, AttackFx | 'default'> = {
  // A green splat of goo on each hero
  slimeSlam: { kind: 'melee', effect: 'goo', at: 'hero', enemyAnim: 'jump', react: { shake: 1, hitStopMs: 60, flinch: true } },
  // A bone-white slash across the hero
  boneSlash: { kind: 'melee', effect: 'slash', at: 'hero', enemyAnim: 'lunge', react: { shake: 1, hitStopMs: 80, flinch: true } },
  // A purple drain: the hit hero bleeds orbs that whip back to the ghost
  soulTouch: { kind: 'projectile', effect: 'drain', at: 'enemy', enemyAnim: 'rise', react: { shake: 0, hitStopMs: 40, flinch: true } },
  // A shield of light on the knight itself; nobody is hit
  raiseShield: { kind: 'self', effect: 'shield', at: 'enemy', enemyAnim: 'glow', react: { shake: 0, hitStopMs: 0, flinch: false } },
  // A crossing double cut with a heavy shake and a long hit-stop
  heavySwing: { kind: 'melee', effect: 'cleave', at: 'hero', enemyAnim: 'lunge', react: { shake: 2, hitStopMs: 140, flinch: true } },
  // Power gathering round the warden: a telegraph, no damage this turn
  gatherPower: { kind: 'charge', effect: 'charge', at: 'enemy', enemyAnim: 'rise', react: { shake: 0, hitStopMs: 0, flinch: false } },
  // The boss jumps and slams: a shock wave across the party's floor, the screen shakes hard
  wardenSlam: { kind: 'aoe', effect: 'shockwave', at: 'floor', enemyAnim: 'jump', react: { shake: 3, hitStopMs: 180, flinch: true } },
  // A quick bone-white stab at each hero: lighter than the slam, a small shake
  boneJab: { kind: 'melee', effect: 'jab', at: 'hero', enemyAnim: 'lunge', react: { shake: 1, hitStopMs: 60, flinch: true } },
  // A grey shield shimmering over the warden; nobody is hit
  stoneSkin: { kind: 'self', effect: 'stone', at: 'enemy', enemyAnim: 'glow', react: { shake: 0, hitStopMs: 0, flinch: false } },
  // The warden rears; a bone-white burst where the skeleton rises in front of it
  summonSkeleton: { kind: 'summon', effect: 'bones', at: 'summoned', enemyAnim: 'rear', react: { shake: 1, hitStopMs: 0, flinch: false } },
  // The golem's skin turns to stone; nobody is hit
  harden: { kind: 'self', effect: 'stone', at: 'enemy', enemyAnim: 'glow', react: { shake: 0, hitStopMs: 0, flinch: false } },
  // A heavy stone fist on each hero
  pound: { kind: 'melee', effect: 'hit', at: 'hero', enemyAnim: 'lunge', react: { shake: 2, hitStopMs: 100, flinch: true } },
  // The king rears and a splat of goo lands where the new slime stands
  split: { kind: 'summon', effect: 'goo', at: 'summoned', enemyAnim: 'rear', react: { shake: 1, hitStopMs: 0, flinch: false } },
  // The king jumps onto the party: goo on each hero, a hard shake
  crush: { kind: 'melee', effect: 'goo', at: 'hero', enemyAnim: 'jump', react: { shake: 2, hitStopMs: 120, flinch: true } },
  // Like the Ghost's touch: orbs drain from each hero back to the wraith
  lifeDrain: { kind: 'projectile', effect: 'drain', at: 'enemy', enemyAnim: 'rise', react: { shake: 0, hitStopMs: 40, flinch: true } },
  // A frost wave across the party's floor
  chillingWail: { kind: 'aoe', effect: 'chill', at: 'floor', enemyAnim: 'rear', react: { shake: 1, hitStopMs: 60, flinch: true } },
  // The Clockmaster's light hand: a quick jab at each hero
  tick: { kind: 'melee', effect: 'jab', at: 'hero', enemyAnim: 'lunge', react: { shake: 1, hitStopMs: 50, flinch: true } },
  // Its heavy hand: a plain hit with a firmer shake
  tock: { kind: 'melee', effect: 'hit', at: 'hero', enemyAnim: 'lunge', react: { shake: 2, hitStopMs: 90, flinch: true } },
  // Winding its spring: a telegraph, no damage this turn
  windUp: { kind: 'charge', effect: 'charge', at: 'enemy', enemyAnim: 'rise', react: { shake: 0, hitStopMs: 0, flinch: false } },
  // The chime rings out across the party's floor
  midnightChime: { kind: 'aoe', effect: 'shockwave', at: 'floor', enemyAnim: 'jump', react: { shake: 2, hitStopMs: 140, flinch: true } },
}

/** The look of an action by its intent id; anything unknown or 'default' plays the generic attack. */
export function attackFxOf(id: string): AttackFx {
  const fx = isMapped(id) ? ATTACK_FX[id] : 'default'
  return fx === 'default' ? DEFAULT_ATTACK : fx
}

/** A stunned enemy skips its action: it reels while stars circle its head, and nobody is hit. */
export const STUNNED: AttackFx = {
  kind: 'self',
  effect: 'stun',
  at: 'enemy',
  enemyAnim: 'rear',
  react: { shake: 0, hitStopMs: 0, flinch: false },
}

/** The look of an enemy's action in its turn: its intent's, or the stun's when it skipped it. */
export const actionFx = (action: { fx: string; stunned: boolean }): AttackFx => (action.stunned ? STUNNED : attackFxOf(action.fx))

const isMapped = (id: string): id is IntentId => Object.hasOwn(ATTACK_FX, id)
