// Classes: one per hero, picked when the run starts; no two heroes share one. Each starts the run
// with one artifact (Dungeon-Pixel-Party).
import type { ArtifactId } from './artifacts.js'
import type { ContentEntry, Modifiers } from './types.js'

export type ClassEntry = ContentEntry & { startingArtifact: ArtifactId }

export const CLASSES = {
  archer: {
    name: 'Archer',
    rarity: 'epic',
    status: 'accepted',
    description: 'Doubles deal x3 damage. Treble damage -25%.',
    trigger: 'On each dart',
    hooks: {
      onDart: ({ hit }) =>
        hit.ring === 'double' ? [{ effect: 'mult_mul', value: 3 }] : hit.ring === 'treble' ? [{ effect: 'mult_mul', value: 0.75 }] : [],
    },
    startingArtifact: 'tinderbox',
  },
  brawler: {
    name: 'Brawler',
    rarity: 'uncommon',
    status: 'accepted',
    description: 'Singles deal x1.5 damage; +20% max HP.',
    trigger: 'On each dart',
    hooks: { onDart: ({ hit }) => (hit.ring === 'single' ? [{ effect: 'mult_mul', value: 1.5 }] : []) },
    modifiers: { maxHp: 1.2 },
    startingArtifact: 'pinCushion',
  },
  mage: {
    name: 'Mage',
    rarity: 'rare',
    status: 'accepted',
    description: 'Trebles deal x2 damage and chain: a second enemy takes the same.',
    trigger: 'On a treble',
    hooks: {
      onDart: ({ hit }) => (hit.ring === 'treble' ? [{ effect: 'mult_mul', value: 2 }] : []),
      afterDart: ({ hit, damage }) => (hit.ring === 'treble' && damage > 0 ? [{ effect: 'damage', value: damage, second: true }] : []),
    },
    startingArtifact: 'piercingSword',
  },
  guardian: {
    name: 'Guardian',
    rarity: 'rare',
    status: 'accepted',
    // shortcut: the second half ("hitting an ally's number gives them block") is left out until an ally's number is defined
    description: 'Every dart that scores gives you 1 block. Keep 50% of unused block each round.',
    trigger: 'On each dart',
    hooks: { onDart: ({ hit }) => (hit.ring !== 'miss' ? [{ effect: 'block', value: 1 }] : []) },
    modifiers: { blockCarry: 0.5 },
    startingArtifact: 'spikedBuckler',
  },
  healer: {
    name: 'Healer',
    rarity: 'rare',
    status: 'accepted',
    description: 'Pick a segment at run start: hitting it heals the party for 2.',
    trigger: 'On each dart',
    hooks: {
      onDart: ({ hit, hero }) =>
        hit.ring !== 'miss' && hit.number === hero.healSegment ? [{ effect: 'heal', value: 2, party: true }] : [],
    },
    startingArtifact: 'twinBuckler',
  },
} as const satisfies Record<string, ClassEntry>

export type ClassId = keyof typeof CLASSES
export const isClassId = (id: string): id is ClassId => Object.hasOwn(CLASSES, id)
export const CLASS_IDS: ClassId[] = Object.keys(CLASSES).filter(isClassId)

/** A class's lasting changes (max HP, block kept); none for a hero without one. */
const ENTRIES: Record<ClassId, ClassEntry> = CLASSES
export const modifiersOf = (id: ClassId | null): Modifiers => (id ? (ENTRIES[id].modifiers ?? {}) : {})
