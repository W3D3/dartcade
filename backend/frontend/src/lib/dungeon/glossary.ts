// What every mechanic on a Dungeons & Darts screen means, in the dungeon's voice, as data. Each text
// is built from the engine's own constants (never a copied number) and the artifact and class
// registries, so a balance change or an edit to either changes the tooltip with it. What an admin can
// override per run (enemies, segment items) is read only from the snapshot's own enemy and intent
// (names, numbers, the announced hit), never from the built-in registry: a renamed enemy or a
// retargeted summon shows as the run has it. A new mechanic has to be listed here: glossary.test.ts
// walks the engine's kinds, effects, rooms and content.
import type { Component } from 'svelte'
import type { DungeonEnemy } from '$lib/api/game-ws'
import { AlarmClock, ArrowUp, Ban, Flame, Ghost, Hourglass, Shield, Snowflake, Sparkles, Swords } from '@lucide/svelte'
import { artifactInfo } from './artifactInfo.svelte'
import { CLASSES, type ClassId } from '$shared/dungeon/content/classes'
import type { RoomType } from '$shared/dungeon/content/rooms'
import type { EffectKind, Intent } from '$shared/dungeon/content/types'
import type { Ring } from '$shared/dungeon/hit'
import { STUN_STREAK } from '$shared/dungeon/clock'
import { DEFENCE_FACTOR } from '$shared/dungeon/defence'
import { DUNGEON_RULES } from '$shared/dungeon/rules'
import type { SpriteId } from './sprites'
import { RARITY_COLOR } from './view'

/** What a tooltip shows. `sprite` is a content id the game already has a pixel sprite for. */
export type Entry = {
  title: string
  text: string
  kicker?: string
  icon?: Component
  sprite?: SpriteId
  art?: string
  outline?: string
  tone?: string
}

/** The live numbers a term reads; each term uses the ones it names. */
export type Live = {
  value?: number
  hp?: number
  max?: number
  /** The name of the intent after this one. */
  next?: string
  /** A list of spots, as text ("doubles", "7, 3"). */
  spots?: string
  left?: number
  floors?: number
  chilled?: boolean
}

const pct = (n: number) => `${Math.round(n * 100)}%`
const times = (n: number) => `x${n}`
const left = (hp?: number, max?: number) => (hp !== undefined && max !== undefined ? `${hp} of ${max} left. ` : '')
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const { gold: GOLD, dartsPerVisit: DARTS, offerSize } = DUNGEON_RULES

export const TERMS = {
  heroHp: ({ hp, max } = {}) => ({
    title: 'Hit points',
    text: `${left(hp, max)}Enemy attacks take Block first, then HP. A rest or a heal brings it back, never past the maximum. At 0 the hero has fallen for the rest of the run: no more darts, no more heals. When every hero has fallen the run is lost.`,
  }),
  enemyHp: ({ hp, max } = {}) => ({
    title: 'Hit points',
    text: `${left(hp, max)}Darts and Burn bring it down; its Block soaks a dart's damage first. At 0 it is slain, and the fight is won once every enemy is.`,
  }),
  block: ({ value = 0 } = {}) => ({
    title: 'Block',
    icon: Shield,
    tone: 'var(--color-dg-block)',
    text: `${value ? `${value} soaks the next hit. ` : ''}Block takes an enemy's damage before your HP does, and is spent as it does. The Guardian, artifacts and runes give it. At the end of every round what is left is lost. Pierce goes straight through it.`,
  }),
  burn: ({ value = 0 } = {}) => ({
    title: 'Burn',
    icon: Flame,
    tone: '#ff8a4c',
    text: `${value ? `${value} damage ` : 'Damage '}at the end of each round, after the enemies act. It never wears off and every new Burn stacks onto it.`,
  }),
  chill: () => ({
    title: 'Chill',
    icon: Snowflake,
    tone: '#5aa0e8',
    text: `Its next attack does ${pct(DUNGEON_RULES.chill)} less damage. The chill ends as soon as it acts.`,
  }),
  weak: ({ spots = '' } = {}) => ({
    title: 'Weak',
    icon: ArrowUp,
    tone: '#5bd37a',
    text: `${spots ? `${cap(spots)}: ` : ''}darts there deal ${times(DEFENCE_FACTOR.weakness)} damage.`,
  }),
  resist: ({ spots = '' } = {}) => ({
    title: 'Resists',
    icon: Shield,
    tone: '#f2a33a',
    text: `${spots ? `${cap(spots)}: ` : ''}darts there deal ${times(DEFENCE_FACTOR.resist)} damage.`,
  }),
  immune: ({ spots = '' } = {}) => ({
    title: 'Immune',
    icon: Ban,
    tone: '#c9bfd8',
    text: `${spots ? `${cap(spots)}: ` : ''}darts there deal no damage at all.`,
  }),
  attack: ({ value = 0 } = {}) => ({
    title: 'Attack',
    icon: Swords,
    tone: '#e0463c',
    text: `When the heroes have thrown, it hits every living hero for ${value}. Block soaks it first. Chill and the difficulty are already counted.`,
  }),
  pierce: ({ value = 0 } = {}) => ({
    title: 'Pierce',
    icon: Ghost,
    tone: '#e0463c',
    text: `It hits every living hero for ${value} and ignores Block: all of it lands on HP.`,
  }),
  enemyBlock: ({ value = 0 } = {}) => ({
    title: 'Block',
    icon: Shield,
    tone: 'var(--color-dg-block)',
    text: `${value} soaks your darts before its HP does. It all drops the next time the enemy acts.`,
  }),
  intentBlock: ({ value = 0 } = {}) => ({
    title: 'Guard',
    icon: Shield,
    tone: 'var(--color-dg-block)',
    text: `It raises ${value} Block that soaks your darts before its HP does. The Block drops when it acts again.`,
  }),
  summon: () => ({
    title: 'Summon',
    text: 'It calls another enemy to the front of the line, so your darts meet it first. Nothing comes while enough enemies already stand.',
  }),
  windup: ({ next } = {}) => ({
    title: 'Winding up',
    icon: Hourglass,
    text: `It does nothing this round and hits nobody.${next ? ` Next round: ${next}.` : ''}`,
  }),
  kill: ({ value = 0 } = {}) => ({
    title: 'To kill',
    text: `${value} damage still stands between the front enemy and the grave.`,
  }),
  round: () => ({
    title: 'Round',
    text: `Every living hero throws one visit in turn, then every living enemy acts, Burn ticks and Block fades.`,
  }),
  visit: ({ left } = {}) => ({
    title: 'Visit',
    text: `A hero throws ${plural(DARTS, 'dart')} a visit${left === undefined ? '' : `, ${left} left`}. Each one lands, hits and resolves at once. Take the darts out to pass the turn.`,
  }),
  floor: ({ value, floors = 0 } = {}) => ({
    title: 'Floor',
    text: `${value ? `Floor ${value} of ${floors}. ` : ''}The act has ${plural(floors, 'floor')}, and the boss waits on the last.`,
  }),
  boss: () => ({ title: 'Boss', tone: '#e0463c', text: 'The act’s final fight. Beat it to win the run.' }),
  gold: () => ({
    title: 'Gold',
    text: `Won from fights: ${GOLD.fight.base} plus ${GOLD.fight.perFloor} per floor, an elite ${GOLD.elite.base} plus ${GOLD.elite.perFloor} per floor. ${
      DUNGEON_RULES.map.weights.shop > 0 ? 'Spend it in a shop.' : 'No shop is open yet, so there is nothing to spend it on.'
    }`,
  }),
  base: () => ({
    title: 'Base',
    text: 'The dart’s score, plus any flat bonus. Each dart deals its Base times its Mult, rounded down, to the front enemy.',
  }),
  mult: () => ({
    title: 'Mult',
    text: `The multiplier. A dart starts at ${times(1)}; effects add to it or multiply it, and an enemy’s Weak or Resist multiplies it too.`,
  }),
  extraDamage: () => ({
    title: 'Extra damage',
    text: 'Damage that lands beside the dart’s own: on the front enemy, or on the next one for a chain.',
  }),
  heal: () => ({ title: 'Heal', tone: 'var(--color-dg-heal)', text: 'Restores HP, never above a hero’s maximum.' }),
  effect: () => ({
    title: 'Effect',
    text: 'Something an artifact, rune or class did for this dart. Burn, Chill, Block and Heal act beside the damage, so the number stays.',
  }),
  vote: () => ({
    title: 'Vote',
    text: 'Each hero’s first dart on a half of the board is their vote. The most darts win and a tie is drawn at random. A 20, a 3, a bull or a miss votes for neither side.',
  }),
  xp: () => ({
    title: 'Run XP',
    text: 'What the finished run pays each hero. The day’s first two runs pay it in full, the next two half, later ones nothing.',
  }),
  ringSingle: () => ({ title: 'Single', text: 'Scores the number as Base.' }),
  ringDouble: () => ({ title: 'Double', text: 'Scores twice the number as Base.' }),
  ringTreble: () => ({ title: 'Treble', text: 'Scores three times the number as Base.' }),
  ringBull: () => ({ title: 'Outer bull', text: 'Scores 25 as Base.' }),
  ringBullseye: () => ({ title: 'Bullseye', text: 'Scores 50 as Base.' }),
  ringMiss: () => ({ title: 'Miss', text: 'Scores nothing: Base 0. It still uses up a dart.' }),
  roomFight: () => ({
    title: 'Fight',
    text: `Win it for gold: ${GOLD.fight.base} plus ${GOLD.fight.perFloor} per floor.`,
  }),
  roomElite: () => ({
    title: 'Elite',
    text: `A harder fight that pays more: ${GOLD.elite.base} plus ${GOLD.elite.perFloor} gold per floor. It can stand on floor ${DUNGEON_RULES.map.eliteFrom} and up.`,
  }),
  roomBoss: () => ({ title: 'Boss', tone: '#e0463c', text: 'The act’s final fight. Beat it to win the run.' }),
  roomTreasure: () => ({ title: 'Treasure', text: `Every hero picks one of ${offerSize} artifacts.` }),
  roomRest: () => ({
    title: 'Rest',
    text: 'Every hero throws one visit and heals by its score, up to their maximum HP. Artifacts do not trigger.',
  }),
  clock: ({ value, left = STUN_STREAK } = {}) => ({
    title: 'Clock',
    icon: AlarmClock,
    tone: '#f2c14e',
    text: `${value ? `It stands on ${value}. ` : ''}Weak (${times(DEFENCE_FACTOR.weakness)}) on the clock number and immune on the two numbers beside it on the board. A dart on the clock number moves it on by its ring: a single 1, a double 2, a treble 3. ${plural(STUN_STREAK, 'hit')} on it in a row, by any hero in the same round, stun it${left < STUN_STREAK ? `: ${left} to go` : ''}. A dart anywhere else, or the enemies' turn, starts the count over.`,
  }),
  stunned: ({ next } = {}) => ({
    title: 'Stunned',
    icon: Sparkles,
    tone: '#f5c030',
    text: `It skips its next action${next ? ` (${next})` : ''}. The stun ends once the enemies' turn has passed it, and a second one in the same round does not add to it.`,
  }),
  roomEvent: () => ({ title: 'Event', text: 'Something happens and the party votes on what to do. The most votes win.' }),
  roomShop: () => ({
    title: 'Shop',
    text: `Every hero is offered ${DUNGEON_RULES.shop.offerSize} artifacts and may buy as many of them as the party's shared gold pays for, then leaves the shop. A common artifact costs ${DUNGEON_RULES.shop.prices.common}, a rare one ${DUNGEON_RULES.shop.prices.rare}.`,
  }),
  eliteReward: () => ({
    title: 'Elite reward',
    text: `Winning an elite fight gives every living hero a free pick of ${offerSize} artifacts, at least ${DUNGEON_RULES.eliteBetter} of them uncommon or better. The boss gives none.`,
  }),
  itemFound: () => ({
    title: 'Segment item found',
    text: `A won fight may drop a segment item: ${DUNGEON_RULES.itemDrop.fight * 100}% of fights, ${DUNGEON_RULES.itemDrop.elite * 100}% of elites. Your next dart's number takes it for the rest of the run, and it fires for every hero who hits that number. A number that holds one already passes it on clockwise; a miss throws again.`,
  }),
  placeItem: () => ({
    title: 'Placing an item',
    text: 'The item goes on the number your next dart hits, for the rest of the run, and fires for every hero who hits that number. A number that holds one already passes it on clockwise; a miss throws again.',
  }),
} as const satisfies Record<string, (live?: Live) => Entry>

export type TermId = keyof typeof TERMS

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export const termEntry = (id: TermId, live: Live = {}): Entry => TERMS[id](live)

// What each engine kind is called in the glossary. Records, so a new kind fails the typecheck here.
export const EFFECT_TERM: Record<EffectKind, TermId> = {
  base_add: 'base',
  mult_add: 'mult',
  mult_mul: 'mult',
  block: 'block',
  heal: 'heal',
  burn: 'burn',
  chill: 'chill',
  gold: 'gold',
  damage: 'extraDamage',
}
export const INTENT_TERM: Record<Intent['kind'], TermId> = { attack: 'attack', block: 'intentBlock', summon: 'summon', none: 'windup' }
export const ROOM_TERM: Record<RoomType, TermId> = {
  fight: 'roomFight',
  elite: 'roomElite',
  boss: 'roomBoss',
  treasure: 'roomTreasure',
  rest: 'roomRest',
  event: 'roomEvent',
  shop: 'roomShop',
}
export const RING_TERM: Record<Ring, TermId> = {
  single: 'ringSingle',
  double: 'ringDouble',
  treble: 'ringTreble',
  bull: 'ringBull',
  bullseye: 'ringBullseye',
  miss: 'ringMiss',
}
export const DEFENCE_TERM = { weak: 'weak', resist: 'resist', immune: 'immune' } as const satisfies Record<string, TermId>

/** Mechanics that have no tooltip on purpose, and why (glossary.test.ts keeps this list honest). */
export const UNTOOLTIPPED: Record<string, string> = {
  'outcome.gold': 'an event decision’s label already says what it pays',
  'outcome.hp': 'an event decision’s label already says what it heals or costs',
  'outcome.artifact': 'an event decision’s label already names the artifact it gives',
  'outcome.item': 'an event decision’s label already names the rune it places',
}

/** The words the text highlights: the titles of the terms a reader can look up. */
export const KEYWORDS = ['Block', 'Burn', 'Chill', 'Pierce', 'Base', 'Mult', 'Weak', 'Resists', 'Immune', 'HP', 'Gold', 'Round', 'Visit']

const KEYWORD_RE = new RegExp(`\\b(${KEYWORDS.join('|')})\\b`)

/** A tooltip's text cut into plain runs and keywords, for the highlight. */
export const highlight = (text: string): { text: string; keyword: boolean }[] =>
  text
    .split(KEYWORD_RE)
    .map((part, i) => ({ text: part, keyword: i % 2 === 1 }))
    .filter(p => p.text !== '')

// Content: the registry's own words, plus what is derived from its data
export function classEntry(id: ClassId, live: { healSegment?: number | null } = {}): Entry {
  const c = CLASSES[id]
  const own = artifactInfo(c.artifact)
  const heal = id === 'healer' && live.healSegment ? ` Your number: ${live.healSegment}.` : ''
  return {
    title: c.name,
    sprite: id,
    kicker: `Class · ${own?.name ?? c.artifact}`,
    text: `${own?.description ?? ''}${heal}`,
  }
}

export const artifactEntry = (id: string, owner: string | null = null): Entry => {
  const a = artifactInfo(id) ?? { name: id, rarity: 'common', trigger: '', description: '', sprite: id }
  return {
    title: a.name,
    art: id,
    outline: RARITY_COLOR[a.rarity],
    kicker: `${cap(a.rarity)}${owner ? ` · ${owner}` : ''} · ${a.trigger}`,
    text: a.description,
  }
}

/** An enemy's shown intent: its own name over the kind's rule, with its number and, for a wind-up, the hard hit it announces. */
export function intentEntry(intent: DungeonEnemy['intent']): Entry {
  const term = intent.pierce ? 'pierce' : INTENT_TERM[intent.kind]
  const next = intent.then ? `${intent.then.name}${intent.then.value === null ? '' : ` for ${intent.then.value}`}` : undefined
  const entry = termEntry(term, { value: intent.value ?? undefined, next })
  return { ...entry, title: intent.name, kicker: entry.title }
}
