// Artifacts as data: rules an admin can edit (the Artifacts tab, #/admin/dungeon/artifacts). A rule is a
// hook, the conditions it fires on and its effects; `artifactEntry` turns the rules into the hooks the
// engine calls (resolve.ts), so an edited artifact plays exactly like code. Only the engine's effect
// kinds exist here: an artifact that needs a new kind or a new condition is a code change.
import type { Hit, Ring } from '../hit.js'
import type { ContentEntry, DamageContext, DartContext, Effect, EffectKind, HeroContext, Rarity, Trigger, VisitContext } from './types.js'

export type Hook = 'onDart' | 'afterDart' | 'afterVisit'

/** When a rule fires; all of a rule's conditions must hold. */
export type Cond =
  | { kind: 'scoring' }
  | { kind: 'rings'; rings: readonly Exclude<Ring, 'miss'>[] }
  | { kind: 'sameAsPrevious' }
  | { kind: 'allThreeSame' }
  | { kind: 'allDifferent' }
  | { kind: 'dart'; n: 1 | 2 | 3 }
  | { kind: 'targetChilled' }
  | { kind: 'anotherEnemy' }
  | { kind: 'healerNumber' }

export type CondKind = Cond['kind']

/** The conditions about the visit as a whole: the only ones an after-visit rule can test (it has no dart). */
export const VISIT_CONDS: readonly CondKind[] = ['allThreeSame', 'allDifferent']

/** A value read from the game: the thrower's block, the visit's damage so far (after a dart), the number hit; times a share, to the nearest `roundTo`. */
export type ValueRef = { from: 'heroBlock' | 'dealtSum' | 'numberHit'; times?: number; roundTo?: number }

export type RuleEffect = { effect: EffectKind; value: number | ValueRef; party?: true; second?: true }

export type Rule = { hook: Hook; when: readonly Cond[]; effects: readonly RuleEffect[] }

/** An artifact as data. `sprite`: the built-in artifact whose pixel sprite shows when the art library has no `art`; `text`: written by hand, else rendered from the rules. */
export type ArtifactDef = {
  name: string
  rarity: Rarity
  trigger: Trigger
  art?: string
  sprite: string
  text?: string
  rules: readonly Rule[]
}

const sameNumber = (a: Hit, b: Hit) => a.ring !== 'miss' && a.number === b.number

type Ctx = {
  hit: Hit | null
  index: number | null
  visit: readonly Hit[]
  previous: Hit | null
  dealt: readonly number[]
  chilled: boolean
  others: number
  hero: HeroContext
}

function holds(c: Cond, x: Ctx): boolean {
  const hit = x.hit
  switch (c.kind) {
    case 'scoring':
      return hit !== null && hit.ring !== 'miss'
    case 'rings':
      return hit !== null && hit.ring !== 'miss' && c.rings.includes(hit.ring)
    case 'sameAsPrevious':
      return hit !== null && x.previous !== null && sameNumber(hit, x.previous)
    case 'allThreeSame':
      return x.visit.length === 3 && x.visit.every(h => sameNumber(h, x.visit[0]))
    case 'allDifferent':
      return x.visit.every(h => h.ring !== 'miss') && new Set(x.visit.map(h => h.number)).size === x.visit.length
    case 'dart':
      return x.index === c.n - 1
    case 'targetChilled':
      return x.chilled
    case 'anotherEnemy':
      return x.others > 0
    case 'healerNumber':
      return hit !== null && hit.ring !== 'miss' && hit.number === x.hero.healSegment
  }
}

const read = (v: ValueRef, x: Ctx): number => {
  const raw = v.from === 'heroBlock' ? x.hero.block : v.from === 'dealtSum' ? x.dealt.reduce((n, d) => n + d, 0) : (x.hit?.number ?? 0)
  const scaled = raw * (v.times ?? 1)
  return v.roundTo ? Math.round(scaled / v.roundTo) * v.roundTo : Math.round(scaled)
}

// A computed value of 0 or less drops its effect (no block, nothing to repeat); a fixed one always applies
function effectsOf(rules: readonly Rule[], hook: Hook, x: Ctx): Effect[] {
  return rules
    .filter(r => r.hook === hook && r.when.every(c => holds(c, x)))
    .flatMap(r =>
      r.effects.flatMap(e => {
        const value = typeof e.value === 'number' ? e.value : read(e.value, x)
        if (typeof e.value !== 'number' && value <= 0) return []
        return [{ effect: e.effect, value, ...(e.party && { party: true as const }), ...(e.second && { second: true as const }) }]
      }),
    )
}

const dartCtx = (c: DartContext, dealt: readonly number[]): Ctx => ({
  hit: c.hit,
  index: c.index,
  visit: c.visit,
  previous: c.previous,
  dealt,
  chilled: c.target?.chilled ?? false,
  others: c.others,
  hero: c.hero,
})

/** The artifact as resolve.ts fires it. */
export function artifactEntry(def: ArtifactDef): ContentEntry {
  const has = (hook: Hook) => def.rules.some(r => r.hook === hook)
  return {
    name: def.name,
    rarity: def.rarity,
    status: 'accepted',
    description: def.text ?? describeArtifact(def),
    trigger: def.trigger,
    ...(def.art !== undefined && { art: def.art }),
    hooks: {
      ...(has('onDart') && { onDart: (c: DartContext) => effectsOf(def.rules, 'onDart', dartCtx(c, c.dealt)) }),
      ...(has('afterDart') && { afterDart: (c: DamageContext) => effectsOf(def.rules, 'afterDart', dartCtx(c, c.dealt)) }),
      ...(has('afterVisit') && {
        afterVisit: (c: VisitContext) =>
          effectsOf(def.rules, 'afterVisit', {
            hit: null,
            index: null,
            visit: c.visit,
            previous: null,
            dealt: [],
            chilled: false,
            others: 0,
            hero: c.hero,
          }),
      }),
    },
  }
}

// ---- The text, rendered from the rules ----

const RING_WORD: Record<Exclude<Ring, 'miss'>, string> = {
  single: 'single',
  double: 'double',
  treble: 'treble',
  bull: 'outer bull',
  bullseye: 'bullseye',
}
const NTH = ['first', 'second', 'third'] as const
const num = (v: number) => String(Math.round(v * 100) / 100)

function condText(c: Cond): string {
  switch (c.kind) {
    case 'scoring':
      return 'the dart scores'
    case 'rings':
      return c.rings.length === 2 && c.rings.includes('bull') && c.rings.includes('bullseye')
        ? 'it is in the bull'
        : `it is a ${c.rings.map(r => RING_WORD[r]).join(' or ')}`
    case 'sameAsPrevious':
      return 'it is on the same segment as your previous dart'
    case 'allThreeSame':
      return 'all three darts are on one segment'
    case 'allDifferent':
      return 'the visit is on three different numbers'
    case 'dart':
      return `it is your ${NTH[c.n - 1]} dart`
    case 'targetChilled':
      return 'the target is chilled'
    case 'anotherEnemy':
      return 'another enemy stands'
    case 'healerNumber':
      return 'it is on your chosen number'
  }
}

function valueText(v: number | ValueRef): string {
  if (typeof v === 'number') return num(v)
  const what = v.from === 'heroBlock' ? 'your block' : v.from === 'dealtSum' ? "the visit's damage so far" : 'the number hit'
  const share = v.times !== undefined && v.times !== 1 ? `${num(v.times)} x ` : ''
  return `${share}${what}${v.roundTo ? ` (to the nearest ${v.roundTo})` : ''}`
}

const signed = (v: string) => (v.startsWith('-') ? v : `+${v}`)

const EFFECT_TEXT: Record<EffectKind, (v: string, e: RuleEffect) => string> = {
  base_add: v => `${signed(v)} damage`,
  mult_add: v => `${signed(v)} Mult`,
  mult_mul: v => `x${v} damage`,
  block: (v, e) => `${v} block${e.party ? ' for the party' : ''}`,
  heal: (v, e) => `heals ${e.party ? 'every hero' : 'you'} ${v}`,
  burn: v => `${v} Burn`,
  chill: () => 'Chill',
  gold: v => `${v} gold`,
  damage: (v, e) => `${v} damage to ${e.second ? 'the next enemy' : 'the front enemy'}`,
}

const HOOK_TEXT: Record<Hook, string> = { onDart: 'A dart', afterDart: 'After a dart lands', afterVisit: 'After your visit' }

/** The artifact's text, one sentence per rule: "A dart, when it is a treble: 10 Burn." */
export function describeArtifact(def: Pick<ArtifactDef, 'rules'>): string {
  if (def.rules.length === 0) return 'Does nothing.'
  return def.rules
    .map(r => {
      const when = r.when.length ? `, when ${r.when.map(condText).join(' and ')}` : ''
      const what = r.effects.length ? r.effects.map(e => EFFECT_TEXT[e.effect](valueText(e.value), e)).join(', ') : 'nothing'
      return `${HOOK_TEXT[r.hook]}${when}: ${what}.`
    })
    .join(' ')
}
