// Artifacts, owned per hero (docs/superpowers/specs/2026-11-27-dungeon-content.md), as data: each is its
// rules (artifactRules.ts), which an admin can also edit at runtime (the Artifacts tab). Add one with an
// entry here; see docs/adding-a-dungeon-artifact.md. `text` keeps the catalogue's wording.
import { DUNGEON_RULES } from '../rules.js'
import type { ArtifactDef } from './artifactRules.js'

export const chillPercent = Math.round(DUNGEON_RULES.chill * 100)

const BULL = ['bull', 'bullseye'] as const
// A class's attack: every scoring dart deals +5
const plus5 = { hook: 'onDart', when: [{ kind: 'scoring' }], effects: [{ effect: 'base_add', value: 5 }] } as const

export const ARTIFACTS = {
  pinCushion: {
    name: 'Pin Cushion',
    art: 'magic-charm',
    sprite: 'pinCushion',
    rarity: 'common',
    trigger: 'On each dart',
    text: 'Each dart on the same segment as your previous dart deals +10 damage.',
    rules: [{ hook: 'onDart', when: [{ kind: 'sameAsPrevious' }], effects: [{ effect: 'base_add', value: 10 }] }],
  },
  twinBuckler: {
    name: 'Twin Buckler',
    art: 'ancient-idol',
    sprite: 'twinBuckler',
    rarity: 'common',
    trigger: 'On a double',
    text: 'Every double you hit also gives you 8 block.',
    rules: [{ hook: 'onDart', when: [{ kind: 'rings', rings: ['double'] }], effects: [{ effect: 'block', value: 8 }] }],
  },
  piercingSword: {
    name: 'Piercing Sword',
    art: 'magic-feather',
    sprite: 'piercingSword',
    rarity: 'uncommon',
    trigger: 'On each dart',
    text: 'Double damage when all three darts hit the same segment: the third deals double and hits again for the first two.',
    // Known only at the third dart: it doubles itself and repays the doubling of the two before
    rules: [
      { hook: 'onDart', when: [{ kind: 'allThreeSame' }], effects: [{ effect: 'mult_mul', value: 2 }] },
      { hook: 'afterDart', when: [{ kind: 'allThreeSame' }], effects: [{ effect: 'damage', value: { from: 'dealtSum' } }] },
    ],
  },
  tinderbox: {
    name: 'Tinderbox',
    art: 'fire-potion',
    sprite: 'tinderbox',
    rarity: 'uncommon',
    trigger: 'On a treble',
    text: 'Trebles apply Burn: 10 damage at the end of each round, stacking.',
    rules: [{ hook: 'onDart', when: [{ kind: 'rings', rings: ['treble'] }], effects: [{ effect: 'burn', value: 10 }] }],
  },
  frostbiteDagger: {
    name: 'Frostbite Dagger',
    art: 'ice-crystal',
    sprite: 'frostbiteDagger',
    rarity: 'rare',
    trigger: 'On a double',
    text: `Doubles apply Chill (enemy attacks -${chillPercent}%). A treble on a chilled enemy shatters it for x2.`,
    rules: [
      { hook: 'onDart', when: [{ kind: 'rings', rings: ['double'] }], effects: [{ effect: 'chill', value: 1 }] },
      {
        hook: 'onDart',
        when: [{ kind: 'rings', rings: ['treble'] }, { kind: 'targetChilled' }],
        effects: [{ effect: 'mult_mul', value: 2 }],
      },
    ],
  },
  spikedBuckler: {
    name: 'Spiked Buckler',
    art: 'cursed-skull',
    sprite: 'spikedBuckler',
    rarity: 'rare',
    trigger: 'After your visit',
    text: 'Your last dart each visit deals bonus damage equal to your current block.',
    rules: [{ hook: 'afterVisit', when: [], effects: [{ effect: 'damage', value: { from: 'heroBlock' } }] }],
  },
  healthPotion: {
    name: 'Health Potion',
    art: 'health-potion',
    sprite: 'healthPotion',
    rarity: 'common',
    trigger: 'On each dart',
    text: 'A dart in the bull heals you 10.',
    rules: [{ hook: 'onDart', when: [{ kind: 'rings', rings: BULL }], effects: [{ effect: 'heal', value: 10 }] }],
  },
  runeCoin: {
    name: 'Rune Coin',
    art: 'rune-coin',
    sprite: 'runeCoin',
    rarity: 'common',
    trigger: 'On a treble',
    text: 'Every treble you hit in a fight earns the party 5 gold.',
    rules: [{ hook: 'onDart', when: [{ kind: 'rings', rings: ['treble'] }], effects: [{ effect: 'gold', value: 5 }] }],
  },
  magicRing: {
    name: 'Magic Ring',
    art: 'magic-ring',
    sprite: 'magicRing',
    rarity: 'uncommon',
    trigger: 'On each dart',
    text: 'Darts in the bull deal x2 damage.',
    rules: [{ hook: 'onDart', when: [{ kind: 'rings', rings: BULL }], effects: [{ effect: 'mult_mul', value: 2 }] }],
  },
  bomb: {
    name: 'Bomb',
    art: 'bomb',
    sprite: 'bomb',
    rarity: 'uncommon',
    trigger: 'On a treble',
    text: 'Every treble also blasts the next enemy for 10.',
    rules: [
      {
        hook: 'afterDart',
        when: [{ kind: 'rings', rings: ['treble'] }, { kind: 'anotherEnemy' }],
        effects: [{ effect: 'damage', value: 10, second: true }],
      },
    ],
  },
  manaPotion: {
    name: 'Mana Potion',
    art: 'mana-potion',
    sprite: 'manaPotion',
    rarity: 'rare',
    trigger: 'On each dart',
    text: 'The third dart of a visit on three different numbers deals x2 damage.',
    rules: [{ hook: 'onDart', when: [{ kind: 'dart', n: 3 }, { kind: 'allDifferent' }], effects: [{ effect: 'mult_mul', value: 2 }] }],
  },
  crystalBall: {
    name: 'Crystal Ball',
    art: 'crystal-ball',
    sprite: 'crystalBall',
    rarity: 'rare',
    trigger: 'On each dart',
    text: 'The first dart of each of your visits deals +15 damage.',
    rules: [{ hook: 'onDart', when: [{ kind: 'dart', n: 1 }, { kind: 'scoring' }], effects: [{ effect: 'base_add', value: 15 }] }],
  },
  // Class artifacts: each class starts with its own and only it can have it (rarity 'class', never offered)
  huntersQuiver: {
    name: "Hunter's Quiver",
    art: 'quiver',
    sprite: 'huntersQuiver',
    rarity: 'class',
    trigger: 'On each dart',
    text: 'Darts in the bull deal x3. Every dart that scores deals +5.',
    rules: [plus5, { hook: 'onDart', when: [{ kind: 'rings', rings: BULL }], effects: [{ effect: 'mult_mul', value: 3 }] }],
  },
  ironKnuckles: {
    name: 'Iron Knuckles',
    art: 'iron-knuckles',
    sprite: 'ironKnuckles',
    rarity: 'class',
    trigger: 'On each dart',
    text: 'Singles deal x2. Every dart that scores deals +5.',
    rules: [plus5, { hook: 'onDart', when: [{ kind: 'rings', rings: ['single'] }], effects: [{ effect: 'mult_mul', value: 2 }] }],
  },
  chainTome: {
    name: 'Chain Tome',
    art: 'spell-book',
    sprite: 'chainTome',
    rarity: 'class',
    trigger: 'On each dart',
    text: 'Trebles deal x4. Every dart that scores deals +5.',
    rules: [plus5, { hook: 'onDart', when: [{ kind: 'rings', rings: ['treble'] }], effects: [{ effect: 'mult_mul', value: 4 }] }],
  },
  towerShield: {
    name: 'Tower Shield',
    art: 'tower-shield',
    sprite: 'towerShield',
    rarity: 'class',
    trigger: 'On each dart',
    text: 'Every dart that scores gives you block: a quarter of the number hit, to the nearest 5. It also deals +5.',
    // A quarter of the number to the nearest 5: 20 gives 5, 1 and 2 give none
    rules: [
      {
        hook: 'onDart',
        when: [{ kind: 'scoring' }],
        effects: [{ effect: 'block', value: { from: 'numberHit', times: 0.25, roundTo: 5 } }],
      },
      plus5,
    ],
  },
  prayerBeads: {
    name: 'Prayer Beads',
    art: 'holy-symbol',
    sprite: 'prayerBeads',
    rarity: 'class',
    trigger: 'On each dart',
    text: 'Pick a number at run start. Darts on it heal every hero 5. Darts on it deal x2.',
    rules: [
      {
        hook: 'onDart',
        when: [{ kind: 'healerNumber' }],
        effects: [
          { effect: 'heal', value: 5, party: true },
          { effect: 'mult_mul', value: 2 },
        ],
      },
    ],
  },
} satisfies Record<string, ArtifactDef>

export type ArtifactId = keyof typeof ARTIFACTS
export const isArtifactId = (id: string): id is ArtifactId => Object.hasOwn(ARTIFACTS, id)
export const ARTIFACT_IDS: ArtifactId[] = Object.keys(ARTIFACTS).filter(isArtifactId)

/** The artifacts a run knows by id: the code's, or its content's (DungeonContent.artifacts). */
export type ArtifactRoster = Readonly<Record<string, ArtifactDef>>

/** A class's own artifact: only its class starts with it, and no treasure or shop offers it. */
export const isClassArtifact = (id: string, roster: ArtifactRoster = ARTIFACTS): boolean => roster[id]?.rarity === 'class'

/** What a treasure or a shop may offer: every artifact of the roster but the class ones. */
export const offeredIds = (roster: ArtifactRoster = ARTIFACTS): string[] => Object.keys(roster).filter(id => !isClassArtifact(id, roster))

/** What a treasure or a shop offers from the code's artifacts. */
export const OFFERED_IDS: string[] = offeredIds()
