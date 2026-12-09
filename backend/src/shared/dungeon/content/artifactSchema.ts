// What an admin's artifact may be (the Artifacts tab, #/admin/dungeon/artifacts): rules over the engine's
// effect kinds and conditions (artifactRules.ts), a built-in sprite to fall back on, an art slug. Bounds
// keep a typo from making a run trivial or endless; the class flag is the code's and stays as it is.
import { z } from 'zod'
import { EFFECT_BOUNDS, EFFECT_KINDS } from './effectBounds.js'
import { ARTIFACT_IDS } from './artifacts.js'
import { VISIT_CONDS, type ArtifactDef } from './artifactRules.js'

export const ARTIFACT_LIMITS = { artifacts: 40, rules: 6, effects: 6, conds: 4, text: 240 } as const

const RINGS = ['single', 'double', 'treble', 'bull', 'bullseye'] as const

const CondSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('scoring') }).strict(),
  z
    .object({
      kind: z.literal('rings'),
      rings: z
        .array(z.enum(RINGS))
        .min(1, 'Pick a ring')
        .refine(r => new Set(r).size === r.length, 'A ring twice'),
    })
    .strict(),
  z.object({ kind: z.literal('sameAsPrevious') }).strict(),
  z.object({ kind: z.literal('allThreeSame') }).strict(),
  z.object({ kind: z.literal('allDifferent') }).strict(),
  z.object({ kind: z.literal('dart'), n: z.union([z.literal(1), z.literal(2), z.literal(3)]) }).strict(),
  z.object({ kind: z.literal('targetChilled') }).strict(),
  z.object({ kind: z.literal('anotherEnemy') }).strict(),
  z.object({ kind: z.literal('healerNumber') }).strict(),
])

const ValueRefSchema = z
  .object({
    from: z.enum(['heroBlock', 'dealtSum', 'numberHit']),
    times: z.number().min(0.05).max(10).optional(),
    roundTo: z.number().int().min(1).max(50).optional(),
  })
  .strict()

const EffectSchema = z
  .object({
    effect: z.enum(EFFECT_KINDS),
    value: z.union([z.number(), ValueRefSchema]),
    party: z.literal(true).optional(),
    second: z.literal(true).optional(),
  })
  .strict()
  .superRefine((e, ctx) => {
    if (typeof e.value !== 'number') return
    const { min, max } = EFFECT_BOUNDS[e.effect]
    if (e.value < min || e.value > max) ctx.addIssue({ code: 'custom', path: ['value'], message: `${e.effect} must be ${min} to ${max}` })
  })

const RuleSchema = z
  .object({
    hook: z.enum(['onDart', 'afterDart', 'afterVisit']),
    when: z.array(CondSchema).max(ARTIFACT_LIMITS.conds),
    effects: z.array(EffectSchema).min(1, 'At least one effect').max(ARTIFACT_LIMITS.effects),
  })
  .strict()
  .superRefine((r, ctx) => {
    // After the visit there is no dart: only the visit-wide conditions, and no per-dart values
    if (r.hook !== 'afterVisit') return
    r.when.forEach((c, i) => {
      if (!VISIT_CONDS.includes(c.kind))
        ctx.addIssue({ code: 'custom', path: ['when', i], message: 'After the visit there is no dart to test' })
    })
    r.effects.forEach((e, i) => {
      if (typeof e.value !== 'number' && e.value.from !== 'heroBlock')
        ctx.addIssue({ code: 'custom', path: ['effects', i, 'value'], message: 'After the visit only your block can be read' })
    })
  })

export const ArtifactDefSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Name it')
      .max(40)
      .refine(s => !/[\u0000-\u001f\u007f]/.test(s), 'No control characters'),
    rarity: z.enum(['common', 'uncommon', 'rare', 'epic', 'legendary', 'class']),
    trigger: z.enum(['On each dart', 'After your visit', 'On a treble', 'On a double', 'After a hit']),
    art: z
      .string()
      .regex(/^[a-z0-9-]{1,48}$/, 'An art library slug')
      .optional(),
    sprite: z.enum(ARTIFACT_IDS),
    text: z.string().trim().min(1).max(ARTIFACT_LIMITS.text).optional(),
    rules: z.array(RuleSchema).max(ARTIFACT_LIMITS.rules),
  })
  .strict() satisfies z.ZodType<ArtifactDef>
