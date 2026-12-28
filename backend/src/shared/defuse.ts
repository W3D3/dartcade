// Bomb Defusal's rules, shared by the game and the SPA: every wire is cut single out within one visit, a
// dart scores against what's left of the live wire, and a wire's colour is how hard its number is to cut
// (the gauge: each number's cheapest cut, found by playing every dart through scoreDart itself). The
// presets deal a fixed mix of colours under a per-wire maximum and a budget for the whole bomb.
// Spec: issue #963 (v1); v2 (#964) adds rules.
import { z } from 'zod'
import type { BullValue } from './checkout.js'
import { effectiveDartScore, type ScoredDart } from './darts.js'
import { pick, shuffle, type Rng } from './rng.js'

/** How a wire must be cut. Every wire is single out today; v2 (#964) adds its rules here (stripes, bull out). */
export type WireRule = { finish: 'any' }

/** What's left of the wire after `dart`, or 'bust' below 0. A miss scores 0 and never busts. */
export function scoreDart(left: number, dart: ScoredDart, bullValue: BullValue): number | 'bust' {
  const next = left - effectiveDartScore(dart, bullValue)
  return next < 0 ? 'bust' : next
}

/** Every scoring dart on the board. */
const BOARD: ScoredDart[] = [
  ...Array.from({ length: 60 }, (_, i) => {
    const number = (i % 20) + 1
    const multiplier = Math.floor(i / 20) + 1
    return { segment: { number, multiplier }, score: number * multiplier }
  }),
  { segment: { number: 25, multiplier: 1 }, score: 25 },
  { segment: { number: 50, multiplier: 1 }, score: 50 },
]

/** The most three darts can score: three treble 20s. */
export const MAX_NUMBER = 180

export const WIRE_COLOURS = ['grey', 'blue', 'yellow'] as const
export type WireColour = (typeof WIRE_COLOURS)[number]

/** A preset's rules for its bomb: no wire scores above `wireMax`, and the wires' scores add up to within `budget`. */
export type PresetGauge = { wireMax: number; budget: { min: number; max: number } }

export const DIFFICULTIES = ['easy', 'normal', 'medium', 'hard', 'extreme', 'custom'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]
export type Preset = Exclude<Difficulty, 'custom'>

/** The difficulty gauge, every number of it in one place to tune. A wire's score is its cheapest cut in one
 *  visit: each dart costs what its bed demands, plus `finish` when the last dart must hit a double, a treble
 *  or the bull (miss it and the visit is gone), so two or three singles are easier than one double. A wire's
 *  colour is the first tier its score fits (`tiers`, the highest score each colour takes); a number above
 *  the last is yellow too, but only a Custom bomb's fixed number can be one. */
export const GAUGE = {
  dart: { single: 1, double: 3, treble: 4, outerBull: 3, bull: 5 },
  finish: 1,
  tiers: { grey: 3, blue: 6, yellow: 9 },
  presets: {
    easy: { wireMax: 3, budget: { min: 8, max: 10 } },
    normal: { wireMax: 5, budget: { min: 18, max: 19 } },
    medium: { wireMax: 6, budget: { min: 24, max: 26 } },
    hard: { wireMax: 8, budget: { min: 30, max: 32 } },
    extreme: { wireMax: 8, budget: { min: 45, max: 47 } },
  },
} as const satisfies {
  dart: Record<'single' | 'double' | 'treble' | 'outerBull' | 'bull', number>
  finish: number
  tiers: Record<WireColour, number>
  presets: Record<Preset, PresetGauge>
}

type Bed = keyof typeof GAUGE.dart
const bedOf = (d: ScoredDart): Bed =>
  d.segment.number === 50
    ? 'bull'
    : d.segment.number === 25
      ? 'outerBull'
      : (['single', 'double', 'treble'] as const)[d.segment.multiplier - 1]
const labelOf = (d: ScoredDart): string =>
  d.segment.number === 50 ? 'Bull' : d.segment.number === 25 ? '25' : `${'SDT'[d.segment.multiplier - 1]}${d.segment.number}`

/** A wire's cheapest cut: its score and the darts, as "S20", "D20", "T19", "25", "Bull". */
export type WireScore = { score: number; route: string[] }

const memo = new Map<string, WireScore | null>()

/** The cheapest cut from `n` within `darts` darts, or null when there is none. */
function cheapest(n: number, bullValue: BullValue, darts: number): WireScore | null {
  if (darts < 1) return null
  const key = `${bullValue}:${n}:${darts}`
  const known = memo.get(key)
  if (known !== undefined) return known
  let best: WireScore | null = null
  for (const d of BOARD) {
    const r = scoreDart(n, d, bullValue)
    if (r === 'bust' || r === n) continue
    const bed = bedOf(d)
    const rest = r === 0 ? { score: bed === 'single' ? 0 : GAUGE.finish, route: [] } : cheapest(r, bullValue, darts - 1)
    if (rest && (!best || GAUGE.dart[bed] + rest.score < best.score))
      best = { score: GAUGE.dart[bed] + rest.score, route: [labelOf(d), ...rest.route] }
  }
  memo.set(key, best)
  return best
}

/** The wire's cheapest cut in one visit, or null when three darts can't cut it. */
export const wireScore = (n: number, bullValue: BullValue): WireScore | null => cheapest(n, bullValue, 3)

/** The wire can be cut from `n` within `darts` darts. */
export const finishable = (n: number, bullValue: BullValue, darts = 3): boolean => cheapest(n, bullValue, darts) !== null

/** A number's colour: the first tier its score fits. */
export const colourOf = (n: number, bullValue: BullValue): WireColour => {
  const score = wireScore(n, bullValue)?.score ?? Infinity
  return WIRE_COLOURS.find(c => score <= GAUGE.tiers[c]) ?? 'yellow'
}

const tables = new Map<string, readonly number[]>()

/** Every number a wire can be cut from in three darts, ascending. */
export function finishableNumbers(bullValue: BullValue): readonly number[] {
  let table = tables.get(bullValue)
  if (!table) tables.set(bullValue, (table = Array.from({ length: MAX_NUMBER }, (_, i) => i + 1).filter(n => finishable(n, bullValue))))
  return table
}

/** The darts to cut the wire from `left` with `darts` darts, or null when they can't: the gauge's cheapest
 *  cut, the route its colour promises (a grey 40 is S20 S20, not X01's D20). */
export const routeFor = (left: number, darts: number, bullValue: BullValue): string[] | null =>
  cheapest(left, bullValue, darts)
    ?.route.slice()
    .sort((a, b) => (THROW_RANK.get(a) ?? 0) - (THROW_RANK.get(b) ?? 0)) ?? null

// The order to throw a route in: the doubles, trebles and bulls first, then the singles, each the biggest
// first. Any order scores the same, and a single left last keeps the cut as cheap as the gauge found it
const THROW_RANK = new Map(BOARD.map(d => [labelOf(d), (bedOf(d) === 'single' ? 1000 : 0) - d.score]))

export const TIME_LIMITS = { min: 60, max: 600, step: 15 } as const
export const WIRE_LIMITS = { min: 4, max: 8 } as const

/** A bomb to deal: each wire a colour (a number of that colour), random (of one of `colours`) or a fixed
 *  number, and the time. A preset is one of these; Custom is the player's own. */
export const BombSpecSchema = z
  .object({
    wires: z
      .array(z.union([z.enum([...WIRE_COLOURS, 'random']), z.number().int().min(1).max(MAX_NUMBER)]))
      .min(WIRE_LIMITS.min)
      .max(WIRE_LIMITS.max),
    colours: z.array(z.enum(WIRE_COLOURS)),
    /** How many of the first wires are dealt in a shuffled order (a preset's fixed mix). */
    shuffle: z.number().int().min(0).max(WIRE_LIMITS.max).optional(),
    timeS: z.number().int().min(TIME_LIMITS.min).max(TIME_LIMITS.max).multipleOf(TIME_LIMITS.step),
  })
  .strict()
export type BombSpec = z.infer<typeof BombSpecSchema>
export type SpecWire = BombSpec['wires'][number]

const times = <const T>(n: number, x: T): T[] => Array.from({ length: n }, () => x)

/** A preset's bomb: its colours in a random order (the last ones after `shuffle` stay last) and its time.
 *  games/defuse.bots.test.ts calibrates the times and `GAUGE.presets` against them: each preset's own bot
 *  level, aiming at the gauge's cheapest cuts, defuses about 70 % of bombs in its time. */
const preset = (wires: WireColour[], timeS: number, shuffled = wires.length): BombSpec => ({
  wires,
  colours: [],
  shuffle: shuffled,
  timeS,
})

export const PRESETS: Record<Preset, BombSpec> = {
  easy: preset(times(5, 'grey'), 375),
  // the most time for its wires: its blues are cut through a double, and a missed double often scores nothing
  normal: preset([...times(3, 'grey'), ...times(3, 'blue')], 540),
  medium: preset([...times(2, 'grey'), ...times(4, 'blue')], 450),
  // the last wire always yellow
  hard: preset([...times(2, 'grey'), ...times(4, 'blue'), 'yellow'], 465, 6),
  extreme: preset(['grey', ...times(4, 'blue'), ...times(3, 'yellow')], 540, 7),
}

/** The bomb a game deals: its preset's, or the Custom one. */
export const specOf = (cfg: { difficulty: Difficulty; custom: BombSpec; presetTimeS?: number }): BombSpec =>
  cfg.difficulty === 'custom'
    ? { ...cfg.custom, shuffle: undefined } // Custom starts as a copy of Normal: its wires keep the order the editor shows
    : { ...PRESETS[cfg.difficulty], timeS: cfg.presetTimeS ?? PRESETS[cfg.difficulty].timeS }

/** A preset's gauge; Custom has none, so its colours deal any number of their tier. */
export const gaugeOf = (difficulty: Difficulty): PresetGauge | null => (difficulty === 'custom' ? null : GAUGE.presets[difficulty])

/** The number flags an admin tunes each preset's time with (seconds); the code default is `PRESETS`'. */
export const PRESET_TIME_FLAGS = {
  easy: 'defuse.time.easy',
  normal: 'defuse.time.normal',
  medium: 'defuse.time.medium',
  hard: 'defuse.time.hard',
  extreme: 'defuse.time.extreme',
} as const satisfies Record<Preset, string>

/** A flag's value as a preset's time: the value if it is a legal bomb time, else the preset's default. */
export const resolvePresetTime = (preset: Preset, value: number): number =>
  BombSpecSchema.shape.timeS.safeParse(value).success ? value : PRESETS[preset].timeS

/** The numbers a colour is dealt from: those of its tier, and under a gauge none above its `wireMax`. */
export function dealable(colour: WireColour, bullValue: BullValue, gauge: PresetGauge | null = null): number[] {
  const max = Math.min(GAUGE.tiers[colour], gauge?.wireMax ?? Infinity)
  return finishableNumbers(bullValue).filter(n => colourOf(n, bullValue) === colour && (wireScore(n, bullValue)?.score ?? Infinity) <= max)
}

/** Why the bomb can't be dealt, or null. */
export function specProblem(spec: unknown, bullValue: BullValue): string | null {
  const parsed = BombSpecSchema.safeParse(spec)
  if (!parsed.success) return 'Invalid custom bomb'
  if (parsed.data.wires.includes('random') && parsed.data.colours.length === 0) return 'Pick the colours a random wire may be'
  const stuck = parsed.data.wires.find(w => typeof w === 'number' && !finishable(w, bullValue))
  return stuck === undefined ? null : `${stuck} can't be cut in three darts`
}

export type DealtWire = { colour: WireColour; number: number }

/** The bomb's total score: what a preset's budget bounds. */
export const bombScore = (wires: DealtWire[], bullValue: BullValue): number =>
  wires.reduce((sum, w) => sum + (wireScore(w.number, bullValue)?.score ?? 0), 0)

/** How many bombs a preset draws looking for one within its budget: Hard's, the tightest, fits about one
 *  draw in six, so 100 draws all miss about once in 60 million bombs. */
const DEAL_TRIES = 100

/** The bomb's wires in order, drawn from `rng`: a replay with the same seed deals the same bomb. Under a
 *  gauge, the first draw whose total is within the budget, else the draw closest to it. */
export function deal(spec: BombSpec, bullValue: BullValue, rng: Rng, gauge: PresetGauge | null = null): DealtWire[] {
  const pool: Record<WireColour, number[]> = {
    grey: dealable('grey', bullValue, gauge),
    blue: dealable('blue', bullValue, gauge),
    yellow: dealable('yellow', bullValue, gauge),
  }
  const draw = (): DealtWire[] => {
    const n = spec.shuffle ?? 0
    const order = [...shuffle(spec.wires.slice(0, n), rng), ...spec.wires.slice(n)]
    return order.map(w => {
      if (typeof w === 'number') return { colour: colourOf(w, bullValue), number: w }
      const colour = w === 'random' ? spec.colours[pick(rng, spec.colours.length)] : w
      return { colour, number: pool[colour][pick(rng, pool[colour].length)] }
    })
  }
  if (!gauge) return draw()
  let closest = { wires: draw(), off: Infinity }
  for (let i = 0; i < DEAL_TRIES; i++) {
    const wires = i === 0 ? closest.wires : draw()
    const total = bombScore(wires, bullValue)
    const off = Math.max(gauge.budget.min - total, total - gauge.budget.max, 0)
    if (off === 0) return wires
    if (off < closest.off) closest = { wires, off }
  }
  return closest.wires
}
