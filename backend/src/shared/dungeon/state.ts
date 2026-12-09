// The pieces of a run's state that the rules pass around.
import type { ClassId } from './content/classes.js'
import type { EnemyEntry } from './content/types.js'
import type { Clock } from './clock.js'
import type { Intent } from './content/types.js'
import { scaledHp, type EnemyScale } from './rules.js'

export type Hero = {
  seat: number
  /** Null until the hero picked one (setup). */
  classId: ClassId | null
  /** The Healer's number; null for every other class. */
  healSegment: number | null
  hp: number
  maxHp: number
  block: number
  /** In the order the hero got them: their hooks fire in this order. */
  /** Ids of the run's artifacts (`DungeonContent.artifacts`). */
  artifacts: string[]
}

export type Enemy = {
  /** Unique within the fight (`e0`, `e1`, …): the trace and the target refer to it. */
  uid: string
  /** An id of the run's enemies (`DungeonContent.enemies`). */
  kind: string
  hp: number
  maxHp: number
  /** What its attacks are multiplied by (party, floor, difficulty: rules.enemyScale), fixed when it appears. */
  power: number
  /** Damage it takes at the end of each round. */
  burn: number
  /** Its next attack does less (rules.chill); cleared once it acts. */
  chilled: boolean
  /** Soaks hero damage before HP (not Burn); gone when it acts again. */
  block: number
  /** Skips its next action; cleared once the enemies' turn passed it. */
  stunned: boolean
  /** A clock enemy's moving weak spot (EnemyEntry.clock); absent for every other enemy. */
  clock?: Clock
  /** What it does in the enemies' turn of this round, planned when the round before ended (planIntents). */
  intent: Intent
}

/** `item`: an id of the run's content (`DungeonContent.items`). */
export type PlacedItem = { number: number; item: string }

export const alive = (x: { hp: number }): boolean => x.hp > 0

/** A new enemy of `kind` with `hp`, before it plans its intent. */
export function newEnemy(uid: string, kind: string, hp: number, power: number, entry: Pick<EnemyEntry, 'clock'>): Omit<Enemy, 'intent'> {
  const enemy = { uid, kind, hp, maxHp: hp, power, burn: 0, chilled: false, block: 0, stunned: false }
  return entry.clock ? { ...enemy, clock: { at: entry.clock.start, streak: 0 } } : enemy
}

/** An encounter's enemies as they appear, front first, at this scale; they plan their intents next (planIntents). */
export function spawnEnemies(
  kinds: readonly string[],
  scale: EnemyScale,
  roster: Readonly<Record<string, Pick<EnemyEntry, 'hp' | 'clock'>>>,
): Omit<Enemy, 'intent'>[] {
  return kinds.map((kind, i) => newEnemy(`e${i}`, kind, scaledHp(roster[kind].hp, scale.hp), scale.power, roster[kind]))
}
