// Classes: one per hero, picked when the run starts; no two heroes share one. A class is its sprite, its
// lasting stats and its class artifact (content/artifacts.ts, rarity 'class'): the artifact holds the
// class's whole rule, shows in the loadout like any other, and is never offered in a treasure or a shop.
import type { ArtifactId } from './artifacts.js'
import type { Modifiers, Status } from './types.js'

export type ClassEntry = { name: string; status: Status; artifact: ArtifactId; modifiers?: Modifiers }

export const CLASSES = {
  archer: { name: 'Archer', status: 'accepted', artifact: 'huntersQuiver' },
  brawler: { name: 'Brawler', status: 'accepted', artifact: 'ironKnuckles', modifiers: { maxHp: 1.2 } },
  mage: { name: 'Mage', status: 'accepted', artifact: 'chainTome' },
  guardian: { name: 'Guardian', status: 'accepted', artifact: 'towerShield', modifiers: { blockCarry: 0.5 } },
  healer: { name: 'Healer', status: 'accepted', artifact: 'prayerBeads' },
} as const satisfies Record<string, ClassEntry>

export type ClassId = keyof typeof CLASSES
export const isClassId = (id: string): id is ClassId => Object.hasOwn(CLASSES, id)
export const CLASS_IDS: ClassId[] = Object.keys(CLASSES).filter(isClassId)

/** A class's lasting changes (max HP, block kept); none for a hero without one. */
const ENTRIES: Record<ClassId, ClassEntry> = CLASSES
export const modifiersOf = (id: ClassId | null): Modifiers => (id ? (ENTRIES[id].modifiers ?? {}) : {})
