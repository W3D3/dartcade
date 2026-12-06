// What an admin's enemy may be (the enemies page, #/admin/dungeon/enemies): every intent kind the engine
// plays (attack, block, summon, none), a cycle or a boss's rhythm, defences and boss phases, the
// built-in sprite it borrows and where it shows up. Bounds keep a typo from making a fight endless.
import { z } from 'zod'
import { ENEMY_IDS } from './enemies.js'
import { ITEM_RINGS } from './segmentItems.js'
import type { EnemyDef } from './types.js'

export const ENEMY_LIMITS = { enemies: 40, intents: 8, moves: 8, phases: 4, spots: 21, appears: 6, note: 200 } as const

const name = z
  .string()
  .trim()
  .min(1, 'Name it')
  .max(40)
  .refine(s => !/[\u0000-\u001f\u007f]/.test(s), 'No control characters')

const Spot = z.union([
  z
    .object({
      number: z
        .number()
        .int()
        .refine(n => (n >= 1 && n <= 20) || n === 25, 'A number is 1 to 20, or 25 for the bull'),
    })
    .strict(),
  z.object({ ring: z.enum(ITEM_RINGS) }).strict(),
])

const DefencesSchema = z
  .object({
    weak: z.array(Spot).max(ENEMY_LIMITS.spots),
    resist: z.array(Spot).max(ENEMY_LIMITS.spots),
    immune: z.array(Spot).max(ENEMY_LIMITS.spots),
  })
  .strict()

const intentBase = {
  id: z
    .string()
    .regex(/^[a-z][a-zA-Z0-9]*$/, 'Letters and digits, starting lower case')
    .max(32),
  name,
  fx: z.string().max(32).optional(),
}

export const IntentSchema = z.discriminatedUnion('kind', [
  z
    .object({ kind: z.literal('attack'), ...intentBase, value: z.number().int().min(0).max(200), pierce: z.literal(true).optional() })
    .strict(),
  z.object({ kind: z.literal('block'), ...intentBase, value: z.number().int().min(0).max(500) }).strict(),
  z
    .object({
      kind: z.literal('summon'),
      ...intentBase,
      enemy: z.string().max(32),
      hp: z.number().min(0.05).max(1),
      cap: z.number().int().min(1).max(4),
    })
    .strict(),
  z.object({ kind: z.literal('none'), ...intentBase }).strict(),
])

const RhythmSchema = z
  .object({
    regular: z.number().int().min(0).max(6),
    moves: z
      .array(z.object({ intent: IntentSchema, weight: z.number().int().min(1).max(10) }).strict())
      .min(1, 'At least one move')
      .max(ENEMY_LIMITS.moves),
    prep: IntentSchema,
    hard: IntentSchema,
  })
  .strict()

export const EnemyDefSchema = z
  .object({
    name,
    rarity: z.enum(['common', 'uncommon', 'rare', 'epic', 'legendary']),
    hp: z.number().int().min(1).max(2000),
    sprite: z.enum(ENEMY_IDS),
    pattern: z.union([z.array(IntentSchema).min(1, 'At least one intent').max(ENEMY_LIMITS.intents), RhythmSchema]),
    defences: DefencesSchema,
    phases: z
      .array(DefencesSchema.extend({ below: z.number().gt(0).lt(1) }))
      .max(ENEMY_LIMITS.phases)
      .optional(),
    clock: z
      .object({ start: z.number().int().min(1).max(20) })
      .strict()
      .optional(),
    note: z.string().max(ENEMY_LIMITS.note),
    appears: z
      .array(
        z
          .object({
            room: z.enum(['fight', 'elite', 'boss']),
            from: z.number().int().min(1).max(9),
            weight: z.number().int().min(1).max(10),
          })
          .strict(),
      )
      .max(ENEMY_LIMITS.appears),
  })
  .strict() satisfies z.ZodType<EnemyDef>
