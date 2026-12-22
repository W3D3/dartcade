// Damage per dart, pop and stack (Dungeon-Pixel-Pop): each dart of the open visit as a timeline of
// beats (its number pops, each modifier stacks onto it as a chip, it lands on the enemy, then the
// extra hits it caused), and once the visit is over its bonus. `popAt` is what the screen shows after
// the first n beats. Pure, so the player only counts beats; the numbers are the server's trace, never
// recomputed here.
import type { DungeonClock, DungeonTrace, DungeonTraceStep } from '$lib/api/game-ws'
import { ENEMIES, isEnemyId } from '$shared/dungeon/content/enemies'
import type { EnemyEntry } from '$shared/dungeon/content/types'
import { onSpot, type Hit, type Spot } from '$shared/dungeon/hit'
import { contentName, dartName, type ItemNames } from './battle'
import type { FxCue } from './fx/effects'
import { DEFENCE_TERM, EFFECT_TERM, artifactEntry, termEntry, type Entry } from './glossary'
import { artifactInfo } from './artifactInfo.svelte'

type Dart = DungeonTrace['darts'][number]

export type Beat =
  | { kind: 'pop'; dart: number }
  | { kind: 'chip'; dart: number; step: DungeonTraceStep }
  | { kind: 'land'; dart: number }
  /** A hit beside the dart's own after it landed (the Mage's chain, Piercing Sword's repeat). */
  | { kind: 'extra'; dart: number; step: DungeonTraceStep }
  | { kind: 'bonus'; step: DungeonTraceStep }

/** How long each beat holds before the next, in ms: a dart with two modifiers is over in about 1.4 s. */
export const BEAT_MS: Record<Beat['kind'], number> = { pop: 300, chip: 340, land: 420, extra: 380, bonus: 520 }

/** With more than one dart still to land, every beat holds this share of its time: the queue catches up. */
export const CATCH_UP = 0.3

const isExtra = (s: DungeonTraceStep) => s.effect === 'damage'

export function beatsOf(trace: DungeonTrace): Beat[] {
  return [
    ...trace.darts.flatMap((d, dart): Beat[] => {
      const steps = d.steps.filter(s => s.source !== 'dart')
      return [
        { kind: 'pop', dart },
        ...steps.filter(s => !isExtra(s)).map((step): Beat => ({ kind: 'chip', dart, step })),
        { kind: 'land', dart },
        ...steps.filter(isExtra).map((step): Beat => ({ kind: 'extra', dart, step })),
      ]
    }),
    ...trace.afterVisit.map((step): Beat => ({ kind: 'bonus', step })),
  ]
}

/** A dart's row in This visit: its segment, its board score, the chips stacked on it so far and, once it landed, its damage and what the enemy's block soaked. */
export type PopRow = { label: string; base: number; chips: DungeonTraceStep[]; damage: number | null; blocked: number }

/** The big number over the enemy: the dart's (or the bonus's) value now, the chip that just changed it, landing once it drops in (with what block soaked). */
/** `target`: the enemy the number pops over, by id: the dart's own target, never a slot position. */
export type PopNow = {
  id: string
  value: number
  modified: boolean
  chip: DungeonTraceStep | null
  landing: boolean
  target: string | null
  blocked: number
}

export type Pop = {
  rows: PopRow[]
  bonus: DungeonTraceStep[]
  total: number
  /** Each enemy's HP as the screen has it so far. */
  hp: Record<string, number>
  /** HP the dart being worked out is about to take, by enemy: its health bar marks that stretch until it lands. */
  losing: Record<string, number>
  /** Block the darts not landed yet still soak, by enemy: added back onto the battle's block (the state after them). */
  soaking: Record<string, number>
  /** Each clock enemy's clock as the darts landed so far have it (the first dart's `before` until one lands). */
  clocks: Record<string, DungeonClock>
  /** An enemy this visit stuns: whether the stunning dart has landed yet. */
  stuns: Record<string, boolean>
  /** The row being played; null between darts and once done. */
  active: number | null
  now: PopNow | null
  done: boolean
}

const valueOf = (s: DungeonTraceStep) => Math.floor(s.base * s.mult)

/** What the screen shows once the first `n` beats played; the last one holds for its time, so the end is one step past it. */
export function popAt(trace: DungeonTrace, n: number): Pop {
  const beats = beatsOf(trace)
  const shown = beats.slice(0, Math.max(0, n))
  const rows: PopRow[] = []
  const bonus: DungeonTraceStep[] = []
  const hp = Object.fromEntries(trace.enemies.map(e => [e.uid, e.hpBefore]))
  const hurt = (s: DungeonTraceStep) => {
    if (s.target !== null) hp[s.target] = Math.max(0, (hp[s.target] ?? 0) - s.value)
  }
  let total = 0
  let now: PopNow | null = null
  shown.forEach((beat, i) => {
    const id = String(i)
    switch (beat.kind) {
      case 'pop': {
        const d = trace.darts[beat.dart]
        const base = d.steps[0]?.base ?? 0
        rows.push({ label: dartName(d.number, d.ring), base, chips: [], damage: null, blocked: 0 })
        now = { id, value: base, modified: false, chip: null, landing: false, target: d.target, blocked: 0 }
        break
      }
      case 'chip': {
        rows[beat.dart].chips.push(beat.step)
        const modifies = beat.step.effect === 'base_add' || beat.step.effect === 'mult_add' || beat.step.effect === 'mult_mul'
        const value = modifies ? valueOf(beat.step) : (now?.value ?? 0)
        now = {
          id,
          value,
          modified: modifies || (now?.modified ?? false),
          chip: beat.step,
          landing: false,
          target: trace.darts[beat.dart].target,
          blocked: 0,
        }
        break
      }
      case 'land': {
        const d = trace.darts[beat.dart]
        rows[beat.dart].damage = d.damage
        rows[beat.dart].blocked = d.blocked
        total += d.damage
        if (d.target !== null) hp[d.target] = d.hpAfter
        now = { id, value: d.damage, modified: now?.modified ?? false, chip: null, landing: true, target: d.target, blocked: d.blocked }
        break
      }
      case 'extra':
        rows[beat.dart].chips.push(beat.step)
        total += beat.step.value
        hurt(beat.step)
        now = {
          id,
          value: beat.step.value,
          modified: true,
          chip: beat.step,
          landing: true,
          target: beat.step.target ?? trace.darts[beat.dart].target,
          blocked: 0,
        }
        break
      case 'bonus':
        bonus.push(beat.step)
        if (isExtra(beat.step)) {
          total += beat.step.value
          hurt(beat.step)
        }
        now = {
          id,
          value: beat.step.value,
          modified: true,
          chip: beat.step,
          landing: isExtra(beat.step),
          target: beat.step.target ?? trace.darts.at(-1)?.target ?? null,
          blocked: 0,
        }
        break
    }
  })
  const done = n > beats.length
  if (done) for (const e of trace.enemies) hp[e.uid] = e.hpAfter
  const soaking: Record<string, number> = {}
  const clocks: Record<string, DungeonClock> = {}
  const stuns: Record<string, boolean> = {}
  trace.darts.forEach((d, i) => {
    const landed = done || (i < rows.length && rows[i].damage !== null)
    if (d.target === null) return
    if (!landed) soaking[d.target] = (soaking[d.target] ?? 0) + d.blocked
    if (!d.clock) return
    if (landed || !(d.target in clocks)) clocks[d.target] = landed ? d.clock.after : d.clock.before
    if (d.clock.stun) stuns[d.target] = landed
  })
  const last = shown.at(-1)
  const active = done || !last || last.kind === 'bonus' ? null : last.dart
  const losing: Record<string, number> = {}
  const working = active === null || rows[active].damage !== null ? null : trace.darts[active]
  if (working?.target) losing[working.target] = Math.max(0, (hp[working.target] ?? 0) - working.hpAfter)
  return { rows, bonus, total: done ? trace.total : total, hp, losing, soaking, clocks, stuns, active, now: done ? null : now, done }
}

/** A trace's darts as far as they go, to tell a dart added (play on) from one changed or taken back (snap). */
export const signature = (trace: DungeonTrace): string[] => [
  ...trace.darts.map(d => `${d.number}${d.ring}:${d.damage}:${d.target}`),
  ...trace.afterVisit.map(s => `after:${s.id}:${s.value}`),
]

export type Chip = {
  /** +70, ×2, Burn 10, Chill. */
  change: string
  /** What fired it: Anvil Rune, Weak to doubles, Brawler. */
  name: string
  /** Line and fill: blue adds, red multiplies, the rest by the effect. */
  line: string
  fill: string
  /** The artifact that made it, by id (its art plays); null for the rest. */
  artifact: string | null
}

const LOOK: Record<DungeonTraceStep['effect'], { line: string; fill: string }> = {
  base_add: { line: '#5aa0e8', fill: '#16263a' },
  mult_add: { line: '#ff6a5e', fill: '#3a1a1c' },
  mult_mul: { line: '#ff6a5e', fill: '#3a1a1c' },
  burn: { line: '#ff8a4c', fill: '#3a2412' },
  chill: { line: '#8fd8ff', fill: '#122a36' },
  block: { line: '#5aa0e8', fill: '#16263a' },
  heal: { line: '#5bd37a', fill: '#123a22' },
  gold: { line: '#f2c14e', fill: '#2c2410' },
  damage: { line: '#f2c14e', fill: '#2c2410' },
}

const num = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))

const RING_WORD = { single: 'singles', double: 'doubles', treble: 'trebles', bull: 'the bull', bullseye: 'the bull' } as const

// The spot of an enemy's defence that the dart hit, in words: "doubles", "20"
function spotWord(kind: string, hit: Hit, pick: 'weak' | 'resist' | 'immune'): string {
  if (!isEnemyId(kind)) return ''
  const e: EnemyEntry = ENEMIES[kind]
  const spots: Spot[] = [e.defences, ...(e.phases ?? [])].flatMap(d => d[pick])
  const spot = spots.find(s => onSpot(hit, s))
  return !spot ? '' : 'ring' in spot ? RING_WORD[spot.ring] : String(spot.number)
}

const DEFENCE = { weakness: ['Weak to', 'weak'], resist: ['Resists', 'resist'], immune: ['Immune to', 'immune'] } as const

/** A step as its chip shows it: the change and who made it. `dart` names a defence's spot ("Weak to doubles"); `items` the run's item names. */
export function chipOf(step: DungeonTraceStep, dart: Pick<Dart, 'number' | 'ring'> | null, items: ItemNames = {}): Chip {
  const id = step.id
  const artifact = step.source === 'artifact' ? id : null
  const defence = step.source === 'weakness' || step.source === 'resist' || step.source === 'immune' ? DEFENCE[step.source] : null
  const hit: Hit | null = dart && { number: dart.number, ring: dart.ring, score: 0 }
  const name = defence ? `${defence[0]} ${hit ? spotWord(id ?? '', hit, defence[1]) : ''}`.trim() : contentName(id, items)
  const change = {
    base_add: `+${num(step.value)}`,
    mult_add: `+${num(step.value)}×`,
    mult_mul: `×${num(step.value)}`,
    burn: `Burn ${num(step.value)}`,
    chill: 'Chill',
    block: `Block ${num(step.value)}`,
    heal: `Heal ${num(step.value)}`,
    gold: `+${num(step.value)} gold`,
    damage: `+${num(step.value)}`,
  }[step.effect]
  return { change, name, ...LOOK[step.effect], artifact }
}

const DEFENCE_MARK = { weakness: 'weak', resist: 'resist', immune: 'immune' } as const

/**
 * A chip's tooltip: why it fired, never a restatement of its number. An artifact's chip is the artifact
 * itself, a defence's the enemy's rule for the spot the dart hit, a segment item's the number it sits on.
 */
export function chipEntry(step: DungeonTraceStep, dart: Pick<Dart, 'number' | 'ring'> | null, items: ItemNames = {}): Entry {
  const c = chipOf(step, dart, items)
  const id = step.id ?? ''
  switch (step.source) {
    case 'artifact':
    case 'afterVisit':
      if (artifactInfo(id)) return artifactEntry(id)
      break
    case 'weakness':
    case 'resist':
    case 'immune': {
      const mark = DEFENCE_MARK[step.source]
      const spots = dart ? spotWord(id, { number: dart.number, ring: dart.ring, score: 0 }, mark) : ''
      return { ...termEntry(DEFENCE_TERM[mark], { spots }), title: c.name }
    }
    case 'segment':
      return {
        title: c.name,
        kicker: 'Segment item',
        text: `${dart ? `It sits on ${dart.number}, and this dart hit ${dart.number}. ` : ''}It fires for every hero who hits its number, for the rest of the run.`,
      }
  }
  return { ...termEntry(EFFECT_TERM[step.effect], { value: step.value }), title: c.name }
}

/** Whether a chip changes the number (it drops in) or only acts beside it (it floats away; Burn stays on the enemy). */
export const stacks = (step: DungeonTraceStep): boolean =>
  step.effect === 'base_add' || step.effect === 'mult_add' || step.effect === 'mult_mul'

/** The pixel effect a beat plays: a landing hit (a killing or big one harder, a stunning one stars), Chill and Burn on their target, block on the thrower. */
export function fxOf(beat: Beat, trace: DungeonTrace): Omit<FxCue, 'id'> | null {
  if (beat.kind === 'land') {
    const d = trace.darts[beat.dart]
    if (d.target && d.clock?.stun) return { kind: 'stun', at: { enemy: d.target } }
    return d.target && d.damage > 0 ? { kind: d.killed || d.damage > 200 ? 'crit' : 'hit', at: { enemy: d.target } } : null
  }
  if (beat.kind === 'pop') return null
  const { effect, target } = beat.step
  if (effect === 'block') return { kind: 'block', at: { hero: trace.seat } }
  if (!target) return null
  if (effect === 'chill' || effect === 'burn') return { kind: effect, at: { enemy: target } }
  return effect === 'damage' ? { kind: 'hit', at: { enemy: target } } : null
}
