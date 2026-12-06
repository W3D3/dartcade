// Room types on the map and the encounters a fight room draws from, by floor.
import type { Appearance } from './types.js'

/** `shop` exists in the spec but has no screen yet: the map generator's weight for it is 0. */
export type RoomType = 'fight' | 'elite' | 'boss' | 'treasure' | 'rest' | 'event' | 'shop'

export const ROOM_TYPES: readonly RoomType[] = ['fight', 'elite', 'boss', 'treasure', 'rest', 'event', 'shop']

export type BattleRoom = Extract<RoomType, 'fight' | 'elite' | 'boss'>
export const isBattleRoom = (t: RoomType): t is BattleRoom => t === 'fight' || t === 'elite' || t === 'boss'

/** An encounter: its enemies, front first. */
export type Encounter = readonly string[]

/** The encounters a room may draw, for floors from `from` up (the last match wins). */
// Three bands, so each step brings one new idea and no floor is a cliff
export const ENCOUNTERS: Record<BattleRoom, { from: number; pool: Encounter[] }[]> = {
  fight: [
    { from: 1, pool: [['slime'], ['skeleton'], ['slime', 'slime']] },
    { from: 3, pool: [['skeleton'], ['ghost'], ['stoneGolem'], ['slime', 'slime'], ['skeleton', 'slime']] },
    { from: 6, pool: [['ghost'], ['stoneGolem'], ['skeleton', 'slime'], ['slime', 'slime']] },
  ],
  elite: [
    { from: 1, pool: [['armoredKnight'], ['slimeKing']] },
    { from: 6, pool: [['armoredKnight'], ['slimeKing'], ['wraith']] },
  ],
  boss: [{ from: 1, pool: [['dungeonWarden']] }],
}

/**
 * The encounters a room on this floor draws from: the code's, plus every enemy of the run's that
 * `appears` there, alone, `weight` times (an admin's content, content/overrides.ts).
 */
export function encounterPool(
  room: BattleRoom,
  floor: number,
  enemies: Readonly<Record<string, { appears: readonly Appearance[] }>> = {},
): Encounter[] {
  const code = ENCOUNTERS[room].filter(b => floor >= b.from).at(-1)?.pool ?? ENCOUNTERS[room][0].pool
  const extra = Object.entries(enemies).flatMap(([id, e]) =>
    e.appears.filter(a => a.room === room && floor >= a.from).flatMap(a => Array.from({ length: a.weight }, () => [id])),
  )
  return [...code, ...extra]
}
