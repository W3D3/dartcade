// Content an admin edits at runtime to prototype and balance (the admin pages under #/admin/dungeon):
// a part's saved document holds only what differs from the code, where an entry with a built-in id
// replaces it and a new id adds one. The code stays the source of truth: final balance goes back into
// it. New runs read the saved set (games/dungeonContent.ts); it is not kept with a game, so a stored run
// replays with whatever is saved now. The schemas here decide what a document may hold.
import { z } from 'zod'
import { CONTROL_CHARS } from '../../names.js'
import { ARTIFACTS } from './artifacts.js'
import { CLASSES } from './classes.js'
import { ENEMIES } from './enemies.js'
import { ITEM_RINGS, SEGMENT_ITEMS, type SegmentItemDef } from './segmentItems.js'
import type { EffectKind } from './types.js'

export const CONTENT_PARTS = ['segments'] as const
export type ContentPart = (typeof CONTENT_PARTS)[number]

export const CONTENT_LIMITS = { items: 40, effects: 6, name: 40, id: 32 } as const

/** The numbers an item can sit on: 1 to 20 and the bull (25). */
export const BOARD_NUMBERS: readonly number[] = [...Array.from({ length: 20 }, (_, i) => i + 1), 25]

/** The values each effect may take, so a typo can't make a fight unwinnable or endless. */
export const EFFECT_BOUNDS: Record<EffectKind, { min: number; max: number }> = {
  base_add: { min: -100, max: 200 },
  mult_add: { min: -5, max: 5 },
  mult_mul: { min: 0, max: 10 },
  block: { min: 0, max: 200 },
  heal: { min: 0, max: 200 },
  burn: { min: 0, max: 200 },
  chill: { min: 1, max: 1 },
  gold: { min: 0, max: 500 },
  damage: { min: 0, max: 500 },
}

export const EFFECT_KINDS = [
  'base_add',
  'mult_add',
  'mult_mul',
  'block',
  'heal',
  'burn',
  'chill',
  'gold',
  'damage',
] as const satisfies readonly EffectKind[]

export const EffectSchema = z
  .object({
    effect: z.enum(EFFECT_KINDS),
    value: z.number(),
    party: z.literal(true).optional(),
    second: z.literal(true).optional(),
  })
  .strict()
  .superRefine((e, ctx) => {
    const { min, max } = EFFECT_BOUNDS[e.effect]
    if (e.value < min || e.value > max) ctx.addIssue({ code: 'custom', path: ['value'], message: `${e.effect} must be ${min} to ${max}` })
  })

const name = z
  .string()
  .trim()
  .min(1, 'Name it')
  .max(CONTENT_LIMITS.name)
  .refine(s => !CONTROL_CHARS.test(s), 'No control characters')

export const SegmentItemSchema = z
  .object({
    name,
    rarity: z.enum(['common', 'uncommon', 'rare', 'epic', 'legendary']),
    rings: z.array(z.enum(ITEM_RINGS)).refine(r => new Set(r).size === r.length, 'A ring twice'),
    effects: z.array(EffectSchema).max(CONTENT_LIMITS.effects),
  })
  .strict()

// Ids of other kinds are taken: the SPA's sprites and names are keyed by id
const TAKEN = new Set([...Object.keys(ARTIFACTS), ...Object.keys(CLASSES), ...Object.keys(ENEMIES)])

export const ContentId = z
  .string()
  .regex(/^[a-z][a-zA-Z0-9]*$/, 'Letters and digits, starting lower case')
  .max(CONTENT_LIMITS.id)
  .refine(id => !TAKEN.has(id), 'Another kind of content has this id')

/** The segments page's document: item overrides and the items on the board when a run starts. */
export const SegmentsDocSchema = z
  .object({
    items: z
      .record(z.string(), SegmentItemSchema)
      .refine(r => Object.keys(r).length <= CONTENT_LIMITS.items, `At most ${CONTENT_LIMITS.items} items`),
    board: z.array(z.object({ number: z.number().int(), item: z.string() }).strict()),
  })
  .strict()
  .superRefine((doc, ctx) => {
    // Here, not as the record's key schema: zod reports a bad key only as "Invalid key in record"
    for (const id of Object.keys(doc.items))
      for (const issue of ContentId.safeParse(id).error?.issues ?? [])
        ctx.addIssue({ code: 'custom', path: ['items', id], message: issue.message })
    const items = { ...SEGMENT_ITEMS, ...doc.items }
    const seen = new Set<number>()
    doc.board.forEach((p, i) => {
      if (!BOARD_NUMBERS.includes(p.number))
        ctx.addIssue({ code: 'custom', path: ['board', i, 'number'], message: `${p.number} is not on the board` })
      else if (seen.has(p.number)) ctx.addIssue({ code: 'custom', path: ['board', i, 'number'], message: `${p.number} holds one item` })
      if (!Object.hasOwn(items, p.item)) ctx.addIssue({ code: 'custom', path: ['board', i, 'item'], message: `No item ${p.item}` })
      seen.add(p.number)
    })
  })

export type SegmentsDoc = z.infer<typeof SegmentsDocSchema>

/** One reason a document is refused: where (`items.x.effects.0.value`) and why. */
export type Issue = { path: string; message: string }

/** A segments document from outside (a request, a file, the database): the document, or every issue. */
export function checkSegments(doc: unknown): { doc: SegmentsDoc; issues: [] } | { doc: null; issues: Issue[] } {
  const r = SegmentsDocSchema.safeParse(doc)
  return r.success
    ? { doc: r.data, issues: [] }
    : { doc: null, issues: r.error.issues.map(i => ({ path: i.path.join('.'), message: i.message })) }
}

export const issueText = (i: Issue): string => `${i.path}: ${i.message}`

export const EMPTY_SEGMENTS: SegmentsDoc = { items: {}, board: [] }

/** The saved document of each part; null: the code's content. */
export type SavedContent = { segments: SegmentsDoc | null }

/** Everything a run plays with: the code's content with the saved documents over it. */
export type DungeonContent = {
  items: Record<string, SegmentItemDef>
  /** Items on the board before the first dart. */
  board: { number: number; item: string }[]
}

/** The code's content with the saved documents over it. */
export function resolveContent(saved: SavedContent): DungeonContent {
  const seg = saved.segments ?? EMPTY_SEGMENTS
  return { items: { ...SEGMENT_ITEMS, ...seg.items }, board: seg.board }
}

export const DEFAULT_CONTENT: DungeonContent = resolveContent({ segments: null })

/** What a document changes against the code: the ids it overrides, the ids it adds, and the board. */
export function segmentsDiff(doc: SegmentsDoc): { changed: string[]; added: string[]; board: boolean } {
  const ids = Object.keys(doc.items)
  return {
    changed: ids.filter(id => Object.hasOwn(SEGMENT_ITEMS, id)),
    added: ids.filter(id => !Object.hasOwn(SEGMENT_ITEMS, id)),
    board: doc.board.length > 0,
  }
}
