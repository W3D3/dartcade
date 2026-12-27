// Bomb Defusal's rules, shared by the game and the SPA: a wire's colour says how it must be finished,
// a dart scores against what's left of the live wire, and the bomb's numbers come from tables built
// by playing every dart through scoreDart itself. Spec: issue #963 (v1); v2 (#964) adds rules.
import { z } from 'zod'
import { checkoutHint, type BullValue } from './checkout.js'
import { effectiveDartScore, isDouble, type ScoredDart } from './darts.js'
import { pick, shuffle, type Rng } from './rng.js'

export const WIRE_COLOURS = ['grey', 'blue', 'yellow'] as const
export type WireColour = (typeof WIRE_COLOURS)[number]

export type WireFinish = 'any' | 'double' | 'treble'

/** How a wire must be cut. An object, so a later rule on every dart of the attempt is a new field. */
export type WireRule = { finish: WireFinish }

export const RULE_OF: Record<WireColour, WireRule> = {
  grey: { finish: 'any' },
  blue: { finish: 'double' },
  yellow: { finish: 'treble' },
}

/** The dart may be the last one of a cut under `finish`. */
export function meetsFinish(dart: ScoredDart, finish: WireFinish): boolean {
  if (finish === 'any') return true
  return finish === 'double' ? isDouble(dart) : dart.segment.multiplier === 3
}

// The lowest number each finish can end on in one dart: below it (and above 0) is a dead end
const LOWEST: Record<WireFinish, number> = { any: 1, double: 2, treble: 3 }

/** Left on `n`, the wire can't be cut any more (1 for blue, 1 or 2 for yellow): a bust. */
export const deadEnd = (n: number, finish: WireFinish): boolean => n > 0 && n < LOWEST[finish]

/** What's left of the wire after `dart`, or 'bust' (below 0, a dead end, or 0 on a dart the rule
 *  doesn't finish on). A miss scores 0 and never busts. */
export function scoreDart(left: number, dart: ScoredDart, rule: WireRule, bullValue: BullValue): number | 'bust' {
  const next = left - effectiveDartScore(dart, bullValue)
  if (next === left) return left
  if (next < 0 || deadEnd(next, rule.finish) || (next === 0 && !meetsFinish(dart, rule.finish))) return 'bust'
  return next
}

/** A dart of the board, with the label routes use (S20, D20, T20, 25, Bull). */
type LabelledDart = ScoredDart & { label: string }

const NUMBERS = Array.from({ length: 20 }, (_, i) => 20 - i)
const at = (m: 1 | 2 | 3, n: number): LabelledDart => ({
  label: `${'SDT'[m - 1]}${n}`,
  segment: { number: n, multiplier: m },
  score: m * n,
})
const OUTER_BULL: LabelledDart = { label: '25', segment: { number: 25, multiplier: 1 }, score: 25 }
const BULL: LabelledDart = { label: 'Bull', segment: { number: 50, multiplier: 1 }, score: 50 }

/** Every scoring dart on the board, in the order routes try them for setting up: trebles (no T1:
 *  S3 scores the same), singles, then the bulls. */
const BOARD: LabelledDart[] = [
  ...NUMBERS.filter(n => n > 1).map(n => at(3, n)),
  ...NUMBERS.map(n => at(1, n)),
  ...NUMBERS.map(n => at(2, n)),
  at(3, 1),
  OUTER_BULL,
  BULL,
]

/** The most three darts can score: three treble 20s. */
export const MAX_NUMBER = 180

const memo = new Map<string, boolean>()

/** The wire can be cut from `n` within `darts` darts. */
export function finishable(n: number, rule: WireRule, bullValue: BullValue, darts = 3): boolean {
  if (n <= 0 || darts < 1) return false
  const key = `${rule.finish}:${bullValue}:${n}:${darts}`
  const known = memo.get(key)
  if (known !== undefined) return known
  const can = BOARD.some(d => {
    const r = scoreDart(n, d, rule, bullValue)
    return r === 0 || (r !== 'bust' && r < n && finishable(r, rule, bullValue, darts - 1))
  })
  memo.set(key, can)
  return can
}

/** Every number a wire of this rule can be cut from in three darts, ascending. */
export const finishableNumbers = (rule: WireRule, bullValue: BullValue): number[] =>
  Array.from({ length: MAX_NUMBER }, (_, i) => i + 1).filter(n => finishable(n, rule, bullValue))

/** The darts to cut the wire from `left` with `darts` darts, or null when they can't. Straight and
 *  double out are the X01 hints; treble out is the first of the fewest darts, high trebles first. */
export function routeFor(left: number, rule: WireRule, darts: number, bullValue: BullValue): string[] | null {
  if (rule.finish !== 'treble') return checkoutHint(left, rule.finish === 'any' ? 'straight' : 'double', darts, undefined, bullValue)
  for (let n = 1; n <= Math.min(darts, 3); n++) {
    const route = search(left, rule, n, bullValue)
    if (route) return route
  }
  return null
}

function search(left: number, rule: WireRule, n: number, bullValue: BullValue): string[] | null {
  for (const d of BOARD) {
    const r = scoreDart(left, d, rule, bullValue)
    if (r === 0 && n === 1) return [d.label]
    if (r === 'bust' || r === 0 || r === left || n === 1) continue
    const rest = search(r, rule, n - 1, bullValue)
    if (rest) return [d.label, ...rest]
  }
  return null
}

export const DIFFICULTIES = ['easy', 'normal', 'hard', 'custom'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]
export type Preset = Exclude<Difficulty, 'custom'>

export const TIME_LIMITS = { min: 60, max: 600, step: 15 } as const
export const WIRE_LIMITS = { min: 4, max: 8 } as const

const Range = z.object({ min: z.number().int().min(1).max(MAX_NUMBER), max: z.number().int().min(1).max(MAX_NUMBER) })

/** A bomb to deal: each wire's colour (or random, from `colours`), the numbers each colour is
 *  dealt from, and the time. A preset is one of these; Custom is the player's own. */
export const BombSpecSchema = z
  .object({
    wires: z
      .array(z.enum([...WIRE_COLOURS, 'random']))
      .min(WIRE_LIMITS.min)
      .max(WIRE_LIMITS.max),
    colours: z.array(z.enum(WIRE_COLOURS)),
    ranges: z.object({ grey: Range, blue: Range, yellow: Range }),
    /** How many of the first wires' colours are dealt in a shuffled order (a preset's fixed mix). */
    shuffle: z.number().int().min(0).max(WIRE_LIMITS.max).optional(),
    timeS: z.number().int().min(TIME_LIMITS.min).max(TIME_LIMITS.max).multipleOf(TIME_LIMITS.step),
  })
  .strict()
export type BombSpec = z.infer<typeof BombSpecSchema>

const times = <const T>(n: number, x: T): T[] => Array.from({ length: n }, () => x)

const RANGES: BombSpec['ranges'] = { grey: { min: 2, max: 60 }, blue: { min: 2, max: 80 }, yellow: { min: 3, max: 120 } }

/** One minute per wire and 30 s for the takeouts; bot runs in games/defuse.bots.test.ts show what that is worth. */
export const PRESETS: Record<Preset, BombSpec> = {
  easy: { wires: times(5, 'grey'), colours: ['grey'], ranges: { ...RANGES, grey: { min: 2, max: 40 } }, timeS: 330 },
  // 3 grey and 3 blue: at most three doubles, in any order
  normal: { wires: [...times(3, 'grey'), ...times(3, 'blue')], colours: [], ranges: RANGES, shuffle: 6, timeS: 390 },
  // 3 grey, 2 blue and 2 treble wires, the last one always yellow
  hard: {
    wires: [...times(3, 'grey'), ...times(2, 'blue'), ...times(2, 'yellow')],
    colours: [],
    shuffle: 6,
    ranges: { grey: { min: 41, max: 100 }, blue: { min: 41, max: 100 }, yellow: { min: 3, max: 120 } },
    timeS: 450,
  },
}

/** The bomb a game deals: its preset's, or the Custom one. */
export const specOf = (cfg: { difficulty: Difficulty; custom: BombSpec; presetTimeS?: number }): BombSpec =>
  cfg.difficulty === 'custom'
    ? { ...cfg.custom, shuffle: undefined } // Custom starts as a copy of Normal: its wires keep the order the editor shows
    : { ...PRESETS[cfg.difficulty], timeS: cfg.presetTimeS ?? PRESETS[cfg.difficulty].timeS }

/** The number flags an admin tunes each preset's time with (seconds); the code default is `PRESETS`'. */
export const PRESET_TIME_FLAGS = { easy: 'defuse.time.easy', normal: 'defuse.time.normal', hard: 'defuse.time.hard' } as const

/** A flag's value as a preset's time: the value if it is a legal bomb time, else the preset's default. */
export const resolvePresetTime = (preset: Preset, value: number): number =>
  BombSpecSchema.shape.timeS.safeParse(value).success ? value : PRESETS[preset].timeS

/** The colours a bomb can deal: the picked ones, plus the allowed ones when a wire is random. */
const coloursOf = (spec: BombSpec): WireColour[] => [...new Set(spec.wires.flatMap(w => (w === 'random' ? spec.colours : [w])))]

/** The numbers a colour is dealt from: its range, cut to what its rule finishes in three darts. */
export const dealable = (spec: BombSpec, colour: WireColour, bullValue: BullValue): number[] =>
  finishableNumbers(RULE_OF[colour], bullValue).filter(n => n >= spec.ranges[colour].min && n <= spec.ranges[colour].max)

/** Why the bomb can't be dealt, or null. */
export function specProblem(spec: unknown, bullValue: BullValue): string | null {
  const parsed = BombSpecSchema.safeParse(spec)
  if (!parsed.success) return 'Invalid custom bomb'
  if (parsed.data.wires.includes('random') && parsed.data.colours.length === 0) return 'Pick the colours a random wire may be'
  const empty = coloursOf(parsed.data).find(c => dealable(parsed.data, c, bullValue).length === 0)
  return empty ? `No ${empty} wire can be cut from ${parsed.data.ranges[empty].min} to ${parsed.data.ranges[empty].max}` : null
}

export type DealtWire = { colour: WireColour; number: number }

/** The bomb's wires in order, drawn from `rng`: a replay with the same seed deals the same bomb. */
export const deal = (spec: BombSpec, bullValue: BullValue, rng: Rng): DealtWire[] => {
  const n = spec.shuffle ?? 0
  const order = [...shuffle(spec.wires.slice(0, n), rng), ...spec.wires.slice(n)]
  return order.map(w => {
    const colour = w === 'random' ? spec.colours[pick(rng, spec.colours.length)] : w
    const numbers = dealable(spec, colour, bullValue)
    return { colour, number: numbers[pick(rng, numbers.length)] }
  })
}
