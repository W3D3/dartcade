// What a piece of content is: an entry of data plus hooks the visit's resolution calls. A hook only
// reads its context and returns effects; resolve.ts applies them in a fixed order and writes one
// trace step per effect, so a new artifact, item or class never touches the engine.
import type { Hit, Spot } from '../hit.js'

/** `class`: a class's own artifact, never offered. */
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'class'

/** The catalogue's status: `accepted` is wanted, `draft` not reviewed yet (rejected entries are not built). */
export type Status = 'accepted' | 'draft' | 'new'

/** What an effect changes. `base_add`, `mult_add` and `mult_mul` change the dart's damage; the rest act beside it. */
export type EffectKind = 'base_add' | 'mult_add' | 'mult_mul' | 'block' | 'heal' | 'burn' | 'chill' | 'gold' | 'damage'

/**
 * One change a hook makes. `party`: a block or heal for every living hero, not only the thrower.
 * `damage` hits the front enemy, or with `second` the next living enemy after the dart's target.
 */
export type Effect = { effect: EffectKind; value: number; party?: true; second?: true }

/** The thrower as a hook sees them. */
export type HeroContext = { seat: number; block: number; healSegment: number | null }

/** What a dart's hooks see as it lands: the dart, the visit's darts so far and the thrower. Later darts are unknown. */
export type DartContext = {
  hit: Hit
  /** 0-based position in the visit. */
  index: number
  /** The visit's darts so far, in throwing order, this one last. */
  visit: readonly Hit[]
  /** The dart before this one in the visit, or null for the first. */
  previous: Hit | null
  /** The damage each earlier dart of the visit dealt. */
  dealt: readonly number[]
  /** The enemy the dart hits (the front one), or null when none is left. */
  target: { kind: string; chilled: boolean; burn: number } | null
  /** Living enemies besides the target as the dart lands. */
  others: number
  hero: HeroContext
}

/** A dart's context once its damage is known. */
export type DamageContext = DartContext & { damage: number }

/** What an after-visit hook sees. */
export type VisitContext = { visit: readonly Hit[]; hero: HeroContext }

/** When a hook fires, for the artifact popup's trigger line. */
export type Trigger = 'On each dart' | 'After your visit' | 'On a treble' | 'On a double' | 'After a hit'

export type Hooks = {
  /** Every dart as it lands: Base, Mult and the effects beside the damage. */
  onDart?(ctx: DartContext): Effect[]
  /** Every dart, after its damage is dealt (a chain to a second enemy). */
  afterDart?(ctx: DamageContext): Effect[]
  /** Once, when the visit is over (its last dart, the last enemy down, or the takeout). */
  afterVisit?(ctx: VisitContext): Effect[]
}

/** Lasting changes to the owner, read outside a visit. */
export type Modifiers = {
  /** Max HP multiplier at the start of the run. */
  maxHp?: number
  /** Share of the unused block kept at the end of a round (0 = all of it resets). */
  blockCarry?: number
}

/** An artifact, a segment item or a class. */
export type ContentEntry = {
  name: string
  rarity: Rarity
  status: Status
  /** The effect as the player reads it (the catalogue's text). */
  description: string
  trigger: Trigger
  hooks: Hooks
  modifiers?: Modifiers
  /** The art library image the entry shows (slug, see api/adminDungeonArt.ts); none, or one the library lacks, shows its pixel sprite. */
  art?: string
}

/** An enemy's defences: what doubles, halves or stops a dart. */
export type Defences = { weak: Spot[]; resist: Spot[]; immune: Spot[] }

/**
 * An enemy's action for one round: a stable `id`, the name the screen and the log give it.
 * `attack` hits every living hero (`pierce`: through their block); `block` gives the enemy block, in its
 * base HP's units, until it acts again; `summon` puts a new `enemy` in front with `hp` times that enemy's
 * base HP, while fewer than `cap` other enemies are alive; `none` does nothing.
 * Block and a summon's HP scale with the summoner's own HP scaling (party size, difficulty).
 */
export type Intent = (
  | { kind: 'attack'; id: string; name: string; value: number; pierce?: true }
  | { kind: 'block'; id: string; name: string; value: number }
  | { kind: 'summon'; id: string; name: string; enemy: string; hp: number; cap: number }
  | { kind: 'none'; id: string; name: string }
) & {
  /** The animation the screen plays for it (an intent id with an entry in the SPA's ATTACK_FX); absent: its own id. */
  fx?: string
}

/**
 * A boss's rhythm: `regular` rounds each drawn from `moves` by weight, then the `prep` round that
 * telegraphs the `hard` hit, then the hard hit, and again.
 */
export type Rhythm = {
  regular: number
  moves: readonly { intent: Intent; weight: number }[]
  prep: Intent
  hard: Intent
}

export type EnemyEntry = {
  name: string
  rarity: Rarity
  /** Base HP for 1 player on Medium (see balance.ts). */
  hp: number
  /** The intents it cycles through, one per round from round 1, or a boss's rhythm. */
  pattern: readonly Intent[] | Rhythm
  defences: Defences
  /** Defences that replace the base ones once HP falls to `below` (a share of max HP), last match wins. */
  phases?: (Defences & { below: number })[]
  /** A moving weak spot that starts on the number `start` (clock.ts): weak there, immune beside it, three hits on it in a row stun. */
  clock?: { start: number }
  note: string
}

/** Where an enemy shows up beyond the code's encounters: alone, in `room` from floor `from` up, `weight` times in the pool. */
export type Appearance = { room: 'fight' | 'elite' | 'boss'; from: number; weight: number }

/** An enemy as a run plays it: the code's entry, or an admin's (content/overrides.ts), with the sprite it borrows. */
export type EnemyDef = EnemyEntry & { sprite: string; appears: readonly Appearance[] }
