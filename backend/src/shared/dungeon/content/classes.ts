// Classes: one per hero, picked when the run starts; no two heroes share one. Each starts the run
// with one artifact (Dungeon-Pixel-Party).
import type { ArtifactId } from './artifacts.js'
import type { Ring } from '../hit.js'
import type { ContentEntry, Modifiers } from './types.js'

export type ClassEntry = ContentEntry & { startingArtifact: ArtifactId }

// The Healer's party heal by the ring its number was hit on
const HEAL: Partial<Record<Ring, number>> = { single: 1, double: 2, treble: 3 }

export const CLASSES = {
  archer: {
    name: 'Archer',
    rarity: 'epic',
    status: 'accepted',
    description: 'Doubles deal x2.5 damage. Trebles deal 25% less.',
    trigger: 'On each dart',
    hooks: {
      onDart: ({ hit }) =>
        hit.ring === 'double' ? [{ effect: 'mult_mul', value: 2.5 }] : hit.ring === 'treble' ? [{ effect: 'mult_mul', value: 0.75 }] : [],
    },
    startingArtifact: 'twinBuckler',
  },
  brawler: {
    name: 'Brawler',
    rarity: 'uncommon',
    status: 'accepted',
    description: 'Singles deal x1.5 damage, +1 for every 4 block you hold. +20% max HP.',
    trigger: 'On each dart',
    hooks: {
      onDart: ({ hit, hero }) =>
        hit.ring === 'single'
          ? [
              { effect: 'mult_mul', value: 1.5 },
              ...(hero.block >= 4 ? [{ effect: 'base_add' as const, value: Math.floor(hero.block / 4) }] : []),
            ]
          : [],
    },
    modifiers: { maxHp: 1.2 },
    startingArtifact: 'pinCushion',
  },
  mage: {
    name: 'Mage',
    rarity: 'rare',
    status: 'accepted',
    description:
      'Trebles deal x1.35 damage, x1.25 more on a chilled enemy, and chain: the next enemy takes the same. With none left, the chain burns the target for a third.',
    trigger: 'On a treble',
    hooks: {
      onDart: ({ hit, target }) => (hit.ring === 'treble' ? [{ effect: 'mult_mul', value: 1.35 * (target?.chilled ? 1.25 : 1) }] : []),
      afterDart: ({ hit, damage, others }) =>
        hit.ring !== 'treble' || damage <= 0
          ? []
          : others > 0
            ? [{ effect: 'damage', value: damage, second: true }]
            : [{ effect: 'burn', value: Math.floor(damage / 3) }],
    },
    startingArtifact: 'tinderbox',
  },
  guardian: {
    name: 'Guardian',
    rarity: 'rare',
    status: 'accepted',
    description: 'Every dart that scores gives you 2 block and every other hero 1. You keep 25% of your unused block each round.',
    trigger: 'On each dart',
    hooks: {
      onDart: ({ hit }) =>
        hit.ring !== 'miss'
          ? [
              { effect: 'block', value: 1, party: true },
              { effect: 'block', value: 1 },
            ]
          : [],
    },
    modifiers: { blockCarry: 0.25 },
    startingArtifact: 'spikedBuckler',
  },
  healer: {
    name: 'Healer',
    rarity: 'rare',
    status: 'accepted',
    description:
      'Pick a number at run start. Darts on it deal x1.5 damage and heal every hero: 1 on a single, 2 on a double, 3 on a treble.',
    trigger: 'On each dart',
    hooks: {
      onDart: ({ hit, hero }) => {
        const heal = hit.number === hero.healSegment ? HEAL[hit.ring] : undefined
        return heal
          ? [
              { effect: 'mult_mul', value: 1.5 },
              { effect: 'heal', value: heal, party: true },
            ]
          : []
      },
    },
    startingArtifact: 'piercingSword',
  },
} as const satisfies Record<string, ClassEntry>

export type ClassId = keyof typeof CLASSES
export const isClassId = (id: string): id is ClassId => Object.hasOwn(CLASSES, id)
export const CLASS_IDS: ClassId[] = Object.keys(CLASSES).filter(isClassId)

/** A class's lasting changes (max HP, block kept); none for a hero without one. */
const ENTRIES: Record<ClassId, ClassEntry> = CLASSES
export const modifiersOf = (id: ClassId | null): Modifiers => (id ? (ENTRIES[id].modifiers ?? {}) : {})
