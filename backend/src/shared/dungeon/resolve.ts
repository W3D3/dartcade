// Resolving darts (spec: "Resolving a visit"). Each dart resolves as it lands, against the front
// living enemy: its triggers fire in a fixed order (segment items, the thrower's artifacts in the
// order owned, the class artifact first, then the target's weakness, resistance and immunity) and every effect
// becomes one trace step, so the screen can pop and explain the dart at once. The after-visit
// triggers fire once, when the visit is over.
import { turnClock, type Clock } from './clock.js'
import { artifactEntry, type ArtifactDef } from './content/artifactRules.js'
import { defencesAt } from './content/enemies.js'
import type { DungeonContent } from './content/overrides.js'
import { itemEntry } from './content/segmentItems.js'
import type { ContentEntry, DamageContext, DartContext, Effect, EffectKind, HeroContext } from './content/types.js'
import { DEFENCE_FACTOR, defencesFiring } from './defence.js'
import type { Hit, Ring } from './hit.js'
import { alive, type Enemy, type Hero, type PlacedItem } from './state.js'

export type TraceSource = 'dart' | 'segment' | 'artifact' | 'weakness' | 'resist' | 'immune' | 'afterVisit'

/** One effect as it fired: `base` and `mult` are the dart's running values after it; `target` the enemy a `damage`, `burn` or `chill` went to. */
export type TraceStep = {
  source: TraceSource
  id: string | null
  effect: EffectKind
  value: number
  base: number
  mult: number
  target: string | null
}

export type TraceDart = {
  number: number
  ring: Ring
  /** The enemy the dart hit; null when every enemy was already dead. */
  target: string | null
  steps: TraceStep[]
  /** Base x Mult, rounded down, less what the target's block soaked; the target loses at most its HP. */
  damage: number
  /** What the target's block soaked of the dart. */
  blocked: number
  hpBefore: number
  hpAfter: number
  killed: boolean
  /** A clock enemy's clock before the dart (its damage used it) and after, and whether the dart stunned it (it was not stunned yet); null for others. */
  clock: { before: Clock; after: Clock; stun: boolean } | null
}

/** A visit as far as it resolved: one dart per dart that landed, then the after-visit steps once it is over. */
export type Trace = {
  seat: number
  darts: TraceDart[]
  afterVisit: TraceStep[]
  /** The visit's damage so far: every dart's and every extra hit's, overkill included. */
  total: number
  /** The front enemy's HP when the visit started. */
  targetHp: number
  /** Each enemy's HP when the visit started and now. */
  enemies: { uid: string; hpBefore: number; hpAfter: number }[]
}

/** The HP the enemies lost over the visit: overkill is wasted and counts for nothing. */
export const dealt = (trace: Trace): number => trace.enemies.reduce((n, e) => n + e.hpBefore - e.hpAfter, 0)

/** The fight as the thrower's darts find it. */
export type Field = { seat: number; heroes: Hero[]; enemies: Enemy[]; items: PlacedItem[]; gold: number; content: DungeonContent }
/** `healed` and `blocked`: the HP the thrower's effects restored and the block they gave, across the party. */
export type FieldResult = { heroes: Hero[]; enemies: Enemy[]; gold: number; healed: number; blocked: number }

type Source = { source: TraceSource; id: string; entry: ContentEntry }

// Who fires for this dart, in trigger order: the items on the number hit, then the artifacts (the class's own first)
// An artifact's hooks, built once per definition (the content object a run holds)
const entries = new WeakMap<ArtifactDef, ContentEntry>()
function entryOf(def: ArtifactDef): ContentEntry {
  const known = entries.get(def)
  if (known) return known
  const e = artifactEntry(def)
  entries.set(def, e)
  return e
}

function sourcesFor(hero: Hero, hit: Hit | null, items: PlacedItem[], content: DungeonContent): Source[] {
  const onNumber = hit ? items.filter(p => hit.ring !== 'miss' && p.number === hit.number) : []
  return [
    ...onNumber.map(p => ({ source: 'segment' as const, id: p.item, entry: itemEntry(content.items[p.item]) })),
    ...hero.artifacts.map(id => ({ source: 'artifact' as const, id, entry: entryOf(content.artifacts[id]) })),
  ]
}

const roundMult = (m: number) => Math.round(m * 1000) / 1000

// A working copy of the field and the effects that act beside a dart's damage
function open(input: Field) {
  const heroes = input.heroes.map(h => ({ ...h }))
  const enemies = input.enemies.map(e => ({ ...e }))
  const hero = heroes.find(h => h.seat === input.seat)
  if (!hero) throw new Error(`no hero in seat ${input.seat}`)
  let gold = input.gold
  let healed = 0
  let blocked = 0
  const front = () => enemies.find(alive) ?? null
  const hurt = (enemy: Enemy, amount: number) => {
    enemy.hp = Math.max(0, enemy.hp - amount)
  }

  // Applies an effect that acts beside the dart's damage; returns the enemy it went to
  const applySide = (e: Effect, target: Enemy | null): Enemy | null => {
    switch (e.effect) {
      case 'block':
        for (const h of e.party ? heroes.filter(alive) : [hero]) {
          h.block += e.value
          blocked += e.value
        }
        return null
      case 'heal':
        for (const h of e.party ? heroes.filter(alive) : [hero]) {
          const hp = Math.min(h.maxHp, h.hp + e.value)
          healed += hp - h.hp
          h.hp = hp
        }
        return null
      case 'gold':
        gold += e.value
        return null
      case 'burn':
        if (target) target.burn += e.value
        return target
      case 'chill':
        if (target) target.chilled = true
        return target
      case 'damage': {
        // An extra hit belongs to the dart's target: once that fell, what is left is wasted, never the next enemy's
        const to = e.second ? (enemies.find(x => alive(x) && x !== target) ?? null) : target
        if (to) hurt(to, e.value)
        return to
      }
      default:
        return null
    }
  }

  return {
    hero,
    enemies,
    front,
    hurt,
    applySide,
    heroContext: (): HeroContext => ({ seat: hero.seat, block: hero.block, healSegment: hero.healSegment }),
    result: (): FieldResult => ({ heroes, enemies, gold, healed, blocked }),
  }
}

/** The last dart of `visit` (the visit's darts so far) as it lands; `dealt` is the damage of each dart before it. */
export function resolveDart(input: Field & { visit: readonly Hit[]; dealt: readonly number[] }): FieldResult & { dart: TraceDart } {
  const f = open(input)
  const index = input.visit.length - 1
  const hit = input.visit[index]
  const target = f.front()
  let base = hit.score
  let mult = 1
  const steps: TraceStep[] = [{ source: 'dart', id: null, effect: 'base_add', value: base, base, mult, target: target?.uid ?? null }]
  const fire = (source: TraceSource, id: string | null, e: Effect) => {
    if (e.effect === 'base_add') base += e.value
    else if (e.effect === 'mult_add') mult = roundMult(mult + e.value)
    else if (e.effect === 'mult_mul') mult = roundMult(mult * e.value)
    const modifies = e.effect === 'base_add' || e.effect === 'mult_add' || e.effect === 'mult_mul'
    const to = modifies ? target : f.applySide(e, target)
    steps.push({ source, id, effect: e.effect, value: e.value, base, mult, target: to?.uid ?? null })
  }

  const ctx = (): DartContext => ({
    hit,
    index,
    visit: input.visit,
    previous: index > 0 ? input.visit[index - 1] : null,
    dealt: input.dealt,
    target: target && { kind: target.kind, chilled: target.chilled, burn: target.burn },
    others: f.enemies.filter(e => alive(e) && e !== target).length,
    hero: f.heroContext(),
  })
  const sources = sourcesFor(f.hero, hit, input.items, input.content)
  for (const s of sources) for (const e of s.entry.hooks.onDart?.(ctx()) ?? []) fire(s.source, s.id, e)

  if (target) {
    const d = defencesAt(target, input.content.enemies)
    for (const kind of defencesFiring(d, hit)) fire(kind, target.kind, { effect: 'mult_mul', value: DEFENCE_FACTOR[kind] })
  }

  const hpBefore = target?.hp ?? 0
  // Never below 0: an admin's item may lower a dart's damage (content/overrides.ts), never heal the enemy
  const raw = target ? Math.max(0, Math.floor(base * mult)) : 0
  // An enemy's block soaks darts only; Burn and an effect's extra hit go around it
  const blocked = target ? Math.min(target.block, raw) : 0
  if (target) target.block -= blocked
  const damage = raw - blocked
  if (target) f.hurt(target, damage)
  const hpAfter = target?.hp ?? 0
  // The clock turns after the damage, so the dart that hits the weak number counts as weak
  let clock: TraceDart['clock'] = null
  if (target?.clock) {
    const turned = turnClock(target.clock, hit)
    clock = { before: target.clock, after: turned.clock, stun: turned.stun && !target.stunned }
    target.clock = turned.clock
    if (turned.stun) target.stunned = true
  }
  for (const s of sources) {
    for (const e of s.entry.hooks.afterDart?.({ ...ctx(), damage } satisfies DamageContext) ?? []) fire(s.source, s.id, e)
  }
  const dart: TraceDart = {
    number: hit.number,
    ring: hit.ring,
    target: target?.uid ?? null,
    steps,
    damage,
    blocked,
    hpBefore,
    hpAfter,
    killed: hpBefore > 0 && hpAfter === 0,
    clock,
  }
  return { ...f.result(), dart }
}

/** The after-visit triggers, once the visit is over; their damage goes to `target`, the last dart's enemy. */
export function resolveAfterVisit(input: Field & { visit: readonly Hit[]; target: string | null }): FieldResult & { steps: TraceStep[] } {
  const f = open(input)
  const steps: TraceStep[] = []
  for (const s of sourcesFor(f.hero, null, input.items, input.content)) {
    for (const e of s.entry.hooks.afterVisit?.({ visit: input.visit, hero: f.heroContext() }) ?? []) {
      const to = f.applySide(e, input.target === null ? null : (f.enemies.find(x => x.uid === input.target) ?? null))
      steps.push({ source: 'afterVisit', id: s.id, effect: e.effect, value: e.value, base: 0, mult: 1, target: to?.uid ?? null })
    }
  }
  return { ...f.result(), steps }
}

/** No enemy is left: the visit is over at once, and darts after it count for nothing. */
export const noEnemyLeft = (enemies: readonly Enemy[]): boolean => !enemies.some(alive)

/** The trace of a visit before its first dart. */
export const startTrace = (seat: number, enemies: readonly Enemy[]): Trace => ({
  seat,
  darts: [],
  afterVisit: [],
  total: 0,
  targetHp: enemies.find(alive)?.hp ?? 0,
  enemies: enemies.map(e => ({ uid: e.uid, hpBefore: e.hp, hpAfter: e.hp })),
})

/** The trace with more darts or after-visit steps, and the enemies' HP now. */
export function extendTrace(trace: Trace, enemies: readonly Enemy[], darts: TraceDart[], afterVisit: TraceStep[]): Trace {
  const extra = [...darts.flatMap(d => d.steps), ...afterVisit].filter(st => st.effect === 'damage' && st.target !== null)
  return {
    ...trace,
    darts: [...trace.darts, ...darts],
    afterVisit: [...trace.afterVisit, ...afterVisit],
    total: trace.total + darts.reduce((n, d) => n + d.damage, 0) + extra.reduce((n, st) => n + st.value, 0),
    enemies: trace.enemies.map(e => ({ ...e, hpAfter: enemies.find(x => x.uid === e.uid)?.hp ?? e.hpAfter })),
  }
}

export type VisitInput = Field & { visit: readonly Hit[] }
export type VisitResult = FieldResult & { trace: Trace }

/** A whole visit, dart by dart and then its after-visit triggers, as the run folds it: a dart after the last enemy fell is not thrown. */
export function resolveVisit(input: VisitInput): VisitResult {
  let field: FieldResult = { heroes: input.heroes, enemies: input.enemies, gold: input.gold, healed: 0, blocked: 0 }
  let trace = startTrace(input.seat, input.enemies)
  const step = (r: FieldResult) => {
    field = { heroes: r.heroes, enemies: r.enemies, gold: r.gold, healed: field.healed + r.healed, blocked: field.blocked + r.blocked }
  }
  let thrown = 0
  while (thrown < input.visit.length && !(thrown > 0 && noEnemyLeft(field.enemies))) {
    const r = resolveDart({ ...input, ...field, visit: input.visit.slice(0, ++thrown), dealt: trace.darts.map(d => d.damage) })
    step(r)
    trace = extendTrace(trace, r.enemies, [r.dart], [])
  }
  const after = resolveAfterVisit({ ...input, ...field, visit: input.visit.slice(0, thrown), target: trace.darts.at(-1)?.target ?? null })
  step(after)
  return { ...field, trace: extendTrace(trace, after.enemies, [], after.steps) }
}
