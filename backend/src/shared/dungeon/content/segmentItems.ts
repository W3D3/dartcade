// Segment items: placed on a number for the rest of the run, they fire for every hero who hits it.
// They are data (which rings trigger them, the effects they give), so an admin can tune them at
// runtime (content/overrides.ts); the hook and the text are built from that data.
import type { Ring } from '../hit.js'
import type { ContentEntry, Effect, EffectKind, Rarity } from './types.js'

export const ITEM_RINGS = ['single', 'double', 'treble', 'bull', 'bullseye'] as const satisfies readonly Exclude<Ring, 'miss'>[]
export type ItemRing = (typeof ITEM_RINGS)[number]

/** A segment item: `rings` empty means a hit on any ring of its number. */
export type SegmentItemDef = { name: string; rarity: Exclude<Rarity, 'class'>; rings: ItemRing[]; effects: Effect[] }

export const SEGMENT_ITEMS = {
  whetstoneRune: { name: 'Whetstone Rune', rarity: 'common', rings: [], effects: [{ effect: 'base_add', value: 10 }] },
  stoneWall: { name: 'Stone Wall', rarity: 'common', rings: [], effects: [{ effect: 'block', value: 5 }] },
} as const satisfies Record<string, SegmentItemDef>

export type SegmentItemId = keyof typeof SEGMENT_ITEMS
export const isSegmentItemId = (id: string): id is SegmentItemId => Object.hasOwn(SEGMENT_ITEMS, id)
export const SEGMENT_ITEM_IDS: SegmentItemId[] = Object.keys(SEGMENT_ITEMS).filter(isSegmentItemId)

const EFFECT_TEXT: Record<EffectKind, (v: number) => string> = {
  base_add: v => `${v < 0 ? '' : '+'}${v} damage`,
  mult_add: v => `${v < 0 ? '' : '+'}${v} Mult`,
  mult_mul: v => `x${v} damage`,
  block: v => `${v} block`,
  heal: v => `heals ${v} HP`,
  burn: v => `${v} Burn`,
  chill: () => 'Chill',
  gold: v => `${v} gold`,
  damage: v => `${v} extra damage`,
}

const RING_TEXT: Record<ItemRing, string> = {
  single: 'singles',
  double: 'doubles',
  treble: 'trebles',
  bull: 'outer bulls',
  bullseye: 'bullseyes',
}

/** One effect as the player reads it. */
export function effectText(e: Effect): string {
  const who = e.party ? ' for the party' : ''
  const where = e.second ? ' to the next enemy' : ''
  return `${EFFECT_TEXT[e.effect](e.value)}${who}${where}`
}

/** The item's text, rendered from its data. */
export function describeItem(def: SegmentItemDef): string {
  const on = def.rings.length === 0 ? 'Hits here' : `${def.rings.map(r => RING_TEXT[r]).join(' and ')} here`
  const what = def.effects.length === 0 ? 'do nothing' : def.effects.map(effectText).join(', ')
  return `${on[0].toUpperCase()}${on.slice(1)}: ${what}.`
}

/** The item as resolve.ts fires it. */
export const itemEntry = (def: SegmentItemDef): ContentEntry => ({
  name: def.name,
  rarity: def.rarity,
  status: 'accepted',
  description: describeItem(def),
  trigger: 'On each dart',
  hooks: { onDart: ({ hit }) => (hit.ring !== 'miss' && (def.rings.length === 0 || def.rings.includes(hit.ring)) ? def.effects : []) },
})
