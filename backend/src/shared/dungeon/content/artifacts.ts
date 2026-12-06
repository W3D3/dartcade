// Artifacts, owned per hero (docs/superpowers/specs/2026-11-27-dungeon-content.md). Add one with an
// entry here and a sprite in the SPA's sprite table: see docs/adding-a-dungeon-artifact.md.
import { DUNGEON_RULES } from '../rules.js'
import type { ContentEntry, DartContext, Effect } from './types.js'

export const chillPercent = Math.round(DUNGEON_RULES.chill * 100)

const sameNumber = (a: { number: number; ring: string }, b: { number: number; ring: string }) => a.ring !== 'miss' && a.number === b.number

const allDifferent = (visit: readonly { number: number; ring: string }[]) =>
  visit.every(h => h.ring !== 'miss') && new Set(visit.map(h => h.number)).size === visit.length

const allThree = (visit: readonly { number: number; ring: string }[]) => visit.length === 3 && visit.every(h => sameNumber(h, visit[0]))

/** A class's attack: every scoring dart deals +5, and `mult` more when `when` holds. */
const scoringPlus5 =
  (mult: number, when: (hit: DartContext['hit']) => boolean) =>
  ({ hit }: DartContext): Effect[] =>
    hit.ring === 'miss' ? [] : [{ effect: 'base_add', value: 5 }, ...(when(hit) ? [{ effect: 'mult_mul' as const, value: mult }] : [])]

export const ARTIFACTS = {
  pinCushion: {
    name: 'Pin Cushion',
    art: 'magic-charm',
    rarity: 'common',
    status: 'accepted',
    description: 'Each dart on the same segment as your previous dart deals +10 damage.',
    trigger: 'On each dart',
    hooks: {
      onDart: ({ hit, previous }) => (previous && sameNumber(hit, previous) ? [{ effect: 'base_add', value: 10 }] : []),
    },
  },
  twinBuckler: {
    name: 'Twin Buckler',
    art: 'ancient-idol',
    rarity: 'common',
    status: 'draft',
    description: 'Every double you hit also gives you 8 block.',
    trigger: 'On a double',
    hooks: { onDart: ({ hit }) => (hit.ring === 'double' ? [{ effect: 'block', value: 8 }] : []) },
  },
  piercingSword: {
    name: 'Piercing Sword',
    art: 'magic-feather',
    rarity: 'uncommon',
    status: 'accepted',
    description: 'Double damage when all three darts hit the same segment: the third deals double and hits again for the first two.',
    trigger: 'On each dart',
    // Known only at the third dart: it doubles itself and repays the doubling of the two before
    hooks: {
      onDart: ({ visit }) => (allThree(visit) ? [{ effect: 'mult_mul', value: 2 }] : []),
      afterDart: ({ visit, dealt }) => {
        const repeat = dealt.reduce((n, d) => n + d, 0)
        return allThree(visit) && repeat > 0 ? [{ effect: 'damage', value: repeat }] : []
      },
    },
  },
  tinderbox: {
    name: 'Tinderbox',
    art: 'fire-potion',
    rarity: 'uncommon',
    status: 'accepted',
    description: 'Trebles apply Burn: 10 damage at the end of each round, stacking.',
    trigger: 'On a treble',
    hooks: { onDart: ({ hit }) => (hit.ring === 'treble' ? [{ effect: 'burn', value: 10 }] : []) },
  },
  frostbiteDagger: {
    name: 'Frostbite Dagger',
    art: 'ice-crystal',
    rarity: 'rare',
    status: 'draft',
    description: `Doubles apply Chill (enemy attacks -${chillPercent}%). A treble on a chilled enemy shatters it for x2.`,
    trigger: 'On a double',
    hooks: {
      onDart: ({ hit, target }) =>
        hit.ring === 'double'
          ? [{ effect: 'chill', value: 1 }]
          : hit.ring === 'treble' && target?.chilled
            ? [{ effect: 'mult_mul', value: 2 }]
            : [],
    },
  },
  spikedBuckler: {
    name: 'Spiked Buckler',
    art: 'cursed-skull',
    rarity: 'rare',
    status: 'accepted',
    description: 'Your last dart each visit deals bonus damage equal to your current block.',
    trigger: 'After your visit',
    hooks: { afterVisit: ({ hero }) => (hero.block > 0 ? [{ effect: 'damage', value: hero.block }] : []) },
  },
  healthPotion: {
    name: 'Health Potion',
    art: 'health-potion',
    rarity: 'common',
    status: 'accepted',
    description: 'A dart in the bull heals you 10.',
    trigger: 'On each dart',
    hooks: { onDart: ({ hit }) => (hit.number === 25 ? [{ effect: 'heal', value: 10 }] : []) },
  },
  runeCoin: {
    name: 'Rune Coin',
    art: 'rune-coin',
    rarity: 'common',
    status: 'accepted',
    description: 'Every treble you hit in a fight earns the party 5 gold.',
    trigger: 'On a treble',
    hooks: { onDart: ({ hit }) => (hit.ring === 'treble' ? [{ effect: 'gold', value: 5 }] : []) },
  },
  magicRing: {
    name: 'Magic Ring',
    art: 'magic-ring',
    rarity: 'uncommon',
    status: 'accepted',
    description: 'Darts in the bull deal x2 damage.',
    trigger: 'On each dart',
    hooks: { onDart: ({ hit }) => (hit.number === 25 ? [{ effect: 'mult_mul', value: 2 }] : []) },
  },
  bomb: {
    name: 'Bomb',
    art: 'bomb',
    rarity: 'uncommon',
    status: 'accepted',
    description: 'Every treble also blasts the next enemy for 10.',
    trigger: 'On a treble',
    hooks: { afterDart: ({ hit, others }) => (hit.ring === 'treble' && others > 0 ? [{ effect: 'damage', value: 10, second: true }] : []) },
  },
  manaPotion: {
    name: 'Mana Potion',
    art: 'mana-potion',
    rarity: 'rare',
    status: 'accepted',
    description: 'The third dart of a visit on three different numbers deals x2 damage.',
    trigger: 'On each dart',
    hooks: { onDart: ({ index, visit }) => (index === 2 && allDifferent(visit) ? [{ effect: 'mult_mul', value: 2 }] : []) },
  },
  crystalBall: {
    name: 'Crystal Ball',
    art: 'crystal-ball',
    rarity: 'rare',
    status: 'accepted',
    description: 'The first dart of each of your visits deals +15 damage.',
    trigger: 'On each dart',
    hooks: { onDart: ({ index, hit }) => (index === 0 && hit.ring !== 'miss' ? [{ effect: 'base_add', value: 15 }] : []) },
  },
  // Class artifacts: each class starts with its own and only it can have it (rarity 'class', never offered)
  huntersQuiver: {
    name: "Hunter's Quiver",
    art: 'quiver',
    rarity: 'class',
    status: 'accepted',
    description: 'Darts in the bull deal x3. Every dart that scores deals +5.',
    trigger: 'On each dart',
    hooks: {
      onDart: scoringPlus5(3, hit => hit.number === 25),
    },
  },
  ironKnuckles: {
    name: 'Iron Knuckles',
    art: 'iron-knuckles',
    rarity: 'class',
    status: 'accepted',
    description: 'Singles deal x2. Every dart that scores deals +5.',
    trigger: 'On each dart',
    hooks: {
      onDart: scoringPlus5(2, hit => hit.ring === 'single'),
    },
  },
  chainTome: {
    name: 'Chain Tome',
    art: 'spell-book',
    rarity: 'class',
    status: 'accepted',
    description: 'Trebles deal x4. Every dart that scores deals +5.',
    trigger: 'On each dart',
    hooks: {
      onDart: scoringPlus5(4, hit => hit.ring === 'treble'),
    },
  },
  towerShield: {
    name: 'Tower Shield',
    art: 'tower-shield',
    rarity: 'class',
    status: 'accepted',
    description: 'Every dart that scores gives you block: a quarter of the number hit, to the nearest 5. It also deals +5.',
    trigger: 'On each dart',
    hooks: {
      onDart: ({ hit }) => {
        // A quarter of the number to the nearest 5: 20 gives 5, 1 and 2 give none
        const block = Math.round(hit.number / 20) * 5
        return hit.ring === 'miss'
          ? []
          : [...(block > 0 ? [{ effect: 'block' as const, value: block }] : []), { effect: 'base_add' as const, value: 5 }]
      },
    },
  },
  prayerBeads: {
    name: 'Prayer Beads',
    art: 'holy-symbol',
    rarity: 'class',
    status: 'accepted',
    description: 'Pick a number at run start. Darts on it heal every hero 5. Darts on it deal x2.',
    trigger: 'On each dart',
    hooks: {
      onDart: ({ hit, hero }) =>
        hit.ring !== 'miss' && hit.number === hero.healSegment
          ? [
              { effect: 'heal', value: 5, party: true },
              { effect: 'mult_mul', value: 2 },
            ]
          : [],
    },
  },
} as const satisfies Record<string, ContentEntry>

export type ArtifactId = keyof typeof ARTIFACTS
export const isArtifactId = (id: string): id is ArtifactId => Object.hasOwn(ARTIFACTS, id)
export const ARTIFACT_IDS: ArtifactId[] = Object.keys(ARTIFACTS).filter(isArtifactId)

/** A class's own artifact: only its class starts with it, and no treasure or shop offers it. */
export const isClassArtifact = (id: ArtifactId): boolean => ARTIFACTS[id].rarity === 'class'

/** What a treasure or a shop may offer. */
export const OFFERED_IDS: ArtifactId[] = ARTIFACT_IDS.filter(id => !isClassArtifact(id))
