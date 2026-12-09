// The run's settings and tuning in one place. `DungeonConfig` is what the lobby picks (checked by the
// module's configMeta); `DUNGEON_RULES` holds every other number a run plays by, so a variant is a
// new config field read in rulesOf, not a constant hunted down in the engine.
import type { RoomType } from './content/rooms.js'

export const DIFFICULTIES = ['easy', 'medium', 'hard', 'expert'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' }

/** Floors in the act; the last one is the boss. */
export const FLOOR_COUNTS = [5, 7, 9] as const

export type DungeonConfig = {
  difficulty: Difficulty
  floors: (typeof FLOOR_COUNTS)[number]
  /** DEV, an admin's artifact test: the first hero starts with this artifact too, and the run pays no XP (like devResolveRoom). */
  grant?: string
}

export const DEFAULT_CONFIG: DungeonConfig = { difficulty: 'medium', floors: 9 }

/** Enemy HP and damage multipliers per difficulty (on top of the party and floor scaling). */
export const DIFFICULTY_SCALE: Record<Difficulty, { hp: number; damage: number }> = {
  easy: { hp: 0.8, damage: 0.8 },
  medium: { hp: 1.25, damage: 1.25 },
  hard: { hp: 1.53, damage: 1.53 },
  expert: { hp: 1.9, damage: 1.9 },
}

export const DUNGEON_RULES = {
  minParty: 1,
  maxParty: 4,
  startHp: 80,
  /** Enemy HP per player in the party. */
  hpPerPlayer: 1,
  /** How much stronger (HP and damage) an enemy is on each floor after the first. */
  perFloor: 0.05,
  /** How much harder an enemy hits for each hero after the first: heroes make each other stronger (block, Chill, heals). */
  damagePerExtraHero: 0.15,
  /** Fixed by the engine's visit (session/apply.ts); the rules read it, never change it. */
  dartsPerVisit: 3,
  /** Segment items one number holds. */
  slotsPerNumber: 1,
  /** Artifacts a treasure offers each hero. */
  offerSize: 3,
  /** The chance a won fight drops a segment item, by room (the boss ends the run). */
  itemDrop: { fight: 0.2, elite: 0.5, boss: 0 },
  /** How many of an elite's offered artifacts are at least uncommon (while the hero has that many left to be offered). */
  eliteBetter: 1,
  /** Artifacts a shop offers each hero, and what each costs from the party's gold by its rarity. */
  shop: { offerSize: 2, prices: { common: 40, uncommon: 60, rare: 90, epic: 120, legendary: 160 } },
  /** How much Chill cuts an enemy's attack. */
  chill: 0.5,
  /** The map generator: lanes across, the weights of the room types on a regular floor. */
  map: {
    lanes: 5,
    weights: { fight: 6, elite: 2, treasure: 3, rest: 2, event: 2, shop: 1 } satisfies Record<Exclude<RoomType, 'boss'>, number>,
    /** The first floor an elite may stand on. */
    eliteFrom: 3,
  },
  /** Gold for a won fight: base plus per floor. */
  gold: { fight: { base: 10, perFloor: 2 }, elite: { base: 25, perFloor: 3 }, boss: { base: 0, perFloor: 0 } },
} as const

export type Rules = typeof DUNGEON_RULES

/** The rules a run with this config plays by. */
export const rulesOf = (_cfg: DungeonConfig): Rules => DUNGEON_RULES

/** How strong an enemy is against its base numbers: `hp` scales its HP (and its block and summons), `power` its attacks. */
export type EnemyScale = { hp: number; power: number }

/** The scale of an enemy that appears on `floor` (1-based) against this party on this difficulty. */
export function enemyScale(players: number, floor: number, difficulty: Difficulty, rules: Rules = DUNGEON_RULES): EnemyScale {
  const deeper = 1 + rules.perFloor * (Math.max(1, floor) - 1)
  const d = DIFFICULTY_SCALE[difficulty]
  return {
    hp: Math.max(1, rules.hpPerPlayer * players) * deeper * d.hp,
    power: (1 + rules.damagePerExtraHero * (players - 1)) * deeper * d.damage,
  }
}

/** A scaled number as the player sees it: to the nearest `step`, never below one step. */
export const roundTo = (value: number, step: number): number => Math.max(step, Math.round(value / step) * step)

/** An enemy's HP once scaled: to the nearest 10. */
export const scaledHp = (base: number, scale: number): number => roundTo(base * scale, 10)

/** An attack's damage from an enemy of this `power`, after Chill: to the nearest 5. */
export const attackDamage = (base: number, power: number, chilled: boolean, rules: Rules): number =>
  roundTo(base * power * (chilled ? 1 - rules.chill : 1), 5)
