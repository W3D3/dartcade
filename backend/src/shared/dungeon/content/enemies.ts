// Enemies with their base HP, attack pattern and defences (1 player, Medium; balance.ts scales them).
import { withClock } from '../clock.js'
import type { Enemy } from '../state.js'
import type { Defences, EnemyEntry, Intent, Rhythm } from './types.js'

const none: Defences = { weak: [], resist: [], immune: [] }

export const ENEMIES = {
  slime: {
    name: 'Slime',
    rarity: 'common',
    hp: 80,
    pattern: [{ kind: 'attack', id: 'slimeSlam', name: 'Slime Slam', value: 8 }],
    defences: { weak: [{ number: 19 }], resist: [{ number: 5 }, { number: 20 }], immune: [] },
    note: 'Tutorial enemy.',
  },
  skeleton: {
    name: 'Skeleton',
    rarity: 'common',
    hp: 120,
    pattern: [{ kind: 'attack', id: 'boneSlash', name: 'Bone Slash', value: 10 }],
    // 19 sits between the immune 7 and 3: the weak spot is worth the risk
    defences: { weak: [{ ring: 'double' }, { number: 19 }], resist: [], immune: [{ number: 7 }, { number: 3 }] },
    note: 'Teaches immunities: 19, between them, is its weak spot.',
  },
  ghost: {
    name: 'Ghost',
    rarity: 'uncommon',
    hp: 135,
    pattern: [{ kind: 'attack', id: 'soulTouch', name: 'Soul Touch', value: 10, pierce: true }],
    defences: { weak: [{ ring: 'double' }], resist: [{ ring: 'treble' }], immune: [] },
    note: 'Ignores your block. Doubles hunters.',
  },
  stoneGolem: {
    name: 'Stone Golem',
    rarity: 'common',
    hp: 140,
    pattern: [
      { kind: 'attack', id: 'pound', name: 'Pound', value: 15 },
      { kind: 'block', id: 'harden', name: 'Harden', value: 25 },
    ],
    defences: { weak: [{ ring: 'treble' }], resist: [], immune: [] },
    note: 'Hardens every other round: hit it hard while it is soft. Trebles crack it.',
  },
  slimeKing: {
    name: 'Slime King',
    rarity: 'uncommon',
    hp: 280,
    pattern: [
      { kind: 'attack', id: 'crush', name: 'Crush', value: 15 },
      { kind: 'summon', id: 'split', name: 'Split', enemy: 'slime', hp: 0.4, cap: 2 },
    ],
    defences: { weak: [{ number: 19 }], resist: [{ number: 5 }, { number: 20 }], immune: [] },
    note: 'Elite: splits off Slimes that stand in front of it. Its 19 is soft.',
  },
  wraith: {
    name: 'Wraith',
    rarity: 'uncommon',
    hp: 200,
    pattern: [
      { kind: 'attack', id: 'lifeDrain', name: 'Life Drain', value: 15, pierce: true },
      { kind: 'attack', id: 'chillingWail', name: 'Chilling Wail', value: 10 },
    ],
    defences: { weak: [{ ring: 'double' }], resist: [], immune: [] },
    phases: [{ below: 1 / 2, weak: [{ ring: 'treble' }], resist: [], immune: [{ ring: 'double' }] }],
    note: 'Elite: weak to doubles, until at half HP it turns them aside and only trebles hurt it more.',
  },
  armoredKnight: {
    name: 'Armored Knight',
    rarity: 'uncommon',
    hp: 220,
    pattern: [
      { kind: 'block', id: 'raiseShield', name: 'Raise Shield', value: 30 },
      { kind: 'attack', id: 'heavySwing', name: 'Heavy Swing', value: 20 },
    ],
    // An elite may resist singles, a regular enemy never does. shortcut: half, not the catalogue's flat 1, until a damage cap effect exists
    defences: { weak: [{ ring: 'treble' }], resist: [{ ring: 'single' }], immune: [] },
    note: 'Only trebles do real damage. Armor tier.',
  },
  clockmaster: {
    name: 'Clockmaster',
    rarity: 'uncommon',
    hp: 200,
    // A drawn tick or tock, the wind-up, the chime: a stun on the chime's round is worth the most
    pattern: {
      regular: 1,
      moves: [
        { intent: { kind: 'attack', id: 'tick', name: 'Tick', value: 10 }, weight: 1 },
        { intent: { kind: 'attack', id: 'tock', name: 'Tock', value: 15 }, weight: 1 },
      ],
      prep: { kind: 'none', id: 'windUp', name: 'Wind Up' },
      hard: { kind: 'attack', id: 'midnightChime', name: 'Midnight Chime', value: 25 },
    },
    defences: none,
    clock: { start: 1 },
    note: 'Elite: weak on the clock number, immune beside it. Every hit on it moves the clock; three in a row stun it.',
  },
  dungeonWarden: {
    name: 'Dungeon Warden',
    rarity: 'legendary',
    hp: 300,
    // A hard hit every fourth round: two drawn moves, the wind-up, the slam
    pattern: {
      regular: 2,
      moves: [
        { intent: { kind: 'attack', id: 'boneJab', name: 'Bone Jab', value: 15 }, weight: 5 },
        { intent: { kind: 'block', id: 'stoneSkin', name: 'Stone Skin', value: 40 }, weight: 3 },
        { intent: { kind: 'summon', id: 'summonSkeleton', name: 'Summon Skeleton', enemy: 'skeleton', hp: 0.4, cap: 2 }, weight: 2 },
      ],
      prep: { kind: 'none', id: 'gatherPower', name: 'Gather Power' },
      hard: { kind: 'attack', id: 'wardenSlam', name: 'Warden Slam', value: 20 },
    },
    defences: { ...none, resist: [{ ring: 'single' }] },
    phases: [
      // 19, between the immune 7 and 3, is weak: the armour still halves a single there, a double or treble pays double
      { below: 2 / 3, weak: [{ number: 19 }], resist: [{ ring: 'single' }], immune: [{ number: 7 }, { number: 3 }] },
      { below: 1 / 3, weak: [{ ring: 'bull' }], resist: [{ ring: 'single' }], immune: [] },
    ],
    note: 'Act 1 boss: armoured, then weak on 19 between immune 7 and 3, then a bull-weak core.',
  },
} as const satisfies Record<string, EnemyEntry>

export type EnemyId = keyof typeof ENEMIES

/** Every intent an enemy can show. */
export function intentsOf(pattern: readonly Intent[] | Rhythm): readonly Intent[] {
  return isRhythm(pattern) ? [...pattern.moves.map(m => m.intent), pattern.prep, pattern.hard] : pattern
}
export const isRhythm = (pattern: readonly Intent[] | Rhythm): pattern is Rhythm => !Array.isArray(pattern)

type IntentsOf<P> = P extends readonly (infer I)[]
  ? I
  : P extends { moves: readonly { intent: infer M }[]; prep: infer A; hard: infer B }
    ? M | A | B
    : never
/** An intent's stable id (the screen's animation for it is keyed by it, never by the name). */
export type IntentId = IntentsOf<(typeof ENEMIES)[EnemyId]['pattern']> extends { id: infer I } ? I : never
// The ids of one enemy's intents, keeping their literal types
const idsOf = (p: (typeof ENEMIES)[EnemyId]['pattern']): IntentId[] =>
  'moves' in p ? [...p.moves.map(m => m.intent.id), p.prep.id, p.hard.id] : p.map(i => i.id)
export const INTENT_IDS: IntentId[] = [...new Set(Object.values(ENEMIES).flatMap(e => idsOf(e.pattern)))]
export const isEnemyId = (id: string): id is EnemyId => Object.hasOwn(ENEMIES, id)
export const ENEMY_IDS: EnemyId[] = Object.keys(ENEMIES).filter(isEnemyId)

/** The enemies a run knows by kind: the code's, or its content's (DungeonContent.enemies). */
export type Roster = Readonly<Record<string, EnemyEntry>>

/** The defences an enemy has now: by its HP (a boss changes them by phase), plus its clock's. */
export function defencesAt(enemy: Pick<Enemy, 'kind' | 'hp' | 'maxHp' | 'clock'>, roster: Roster = ENEMIES): Defences {
  const entry = roster[enemy.kind]
  const phase = (entry.phases ?? []).filter(p => enemy.hp <= p.below * enemy.maxHp).at(-1)
  const d = phase ?? entry.defences
  return enemy.clock ? withClock(d, enemy.clock) : d
}
