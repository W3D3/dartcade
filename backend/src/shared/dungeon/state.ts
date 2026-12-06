// The pieces of a run's state that the rules pass around.
import type { ArtifactId } from './content/artifacts.js'
import type { ClassId } from './content/classes.js'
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
  artifacts: ArtifactId[]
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
  /** What it does in the enemies' turn of this round, planned when the round before ended (planIntents). */
  intent: Intent
}

/** `item`: an id of the run's content (`DungeonContent.items`). */
export type PlacedItem = { number: number; item: string }

export const alive = (x: { hp: number }): boolean => x.hp > 0

/** An encounter's enemies as they appear, front first, at this scale; they plan their intents next (planIntents). */
export function spawnEnemies(
  kinds: readonly string[],
  scale: EnemyScale,
  roster: Readonly<Record<string, { hp: number }>>,
): Omit<Enemy, 'intent'>[] {
  return kinds.map((kind, i) => {
    const hp = scaledHp(roster[kind].hp, scale.hp)
    return { uid: `e${i}`, kind, hp, maxHp: hp, power: scale.power, burn: 0, chilled: false, block: 0 }
  })
}
