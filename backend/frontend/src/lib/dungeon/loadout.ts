// What a hero carries, read off the snapshot for the loadout popup. Texts come from the content
// registries, so an edited artifact or class shows its live numbers. The engine tracks no hero
// statuses and no per-fight counters (hooks read only the visit), so none are listed.
import type { DungeonGame } from '$lib/api/game-ws'
import { ARTIFACTS, isArtifactId, type ArtifactId } from '$shared/dungeon/content/artifacts'
import { CLASSES, isClassId, modifiersOf, type ClassId } from '$shared/dungeon/content/classes'
import type { Rarity } from '$shared/dungeon/content/types'

type Passive = { id: string; name: string; rarity: Rarity; description: string; trigger: string }
export type Loadout = {
  name: string
  classId: ClassId | null
  hp: number
  maxHp: number
  block: number
  dead: boolean
  healSegment: number | null
  /** The share of unused block the hero's class keeps each round. */
  blockCarry: number
  passive: Passive | null
  /** Artifacts are owned per hero (never party-wide), in the order the hero got them. */
  artifacts: (Passive & { id: ArtifactId })[]
}

export function loadoutOf(hero: DungeonGame['heroes'][number], name: string): Loadout {
  const classId = hero.classId && isClassId(hero.classId) ? hero.classId : null
  const c = classId ? CLASSES[classId] : null
  return {
    name,
    classId,
    hp: hero.hp,
    maxHp: hero.maxHp,
    block: hero.block,
    dead: hero.hp === 0,
    healSegment: hero.healSegment,
    blockCarry: modifiersOf(classId).blockCarry ?? 0,
    passive: c && classId ? { id: classId, name: c.name, rarity: c.rarity, description: c.description, trigger: c.trigger } : null,
    artifacts: hero.artifacts.filter(isArtifactId).map(id => ({ id, ...pick(ARTIFACTS[id]) })),
  }
}

const pick = ({ name, rarity, description, trigger }: Omit<Passive, 'id'>) => ({ name, rarity, description, trigger })
