// Content an admin edits at runtime to prototype and balance (the admin pages under #/admin/dungeon):
// a part's saved document holds only what differs from the code, where an entry with a built-in id
// replaces it and a new id adds one. The code stays the source of truth: final balance goes back into
// it. New runs read the saved set (games/dungeonContent.ts); it is not kept with a game, so a stored run
// replays with whatever is saved now. The schemas here decide what a document may hold.
import { z } from 'zod'
import { CONTROL_CHARS } from '../../names.js'
import { ARTIFACTS, isClassArtifact } from './artifacts.js'
import { CLASSES } from './classes.js'
import { ENEMIES } from './enemies.js'
import { EFFECT_BOUNDS, EFFECT_KINDS } from './effectBounds.js'
import { ArtifactDefSchema, ARTIFACT_LIMITS } from './artifactSchema.js'
import type { ArtifactDef } from './artifactRules.js'
import { ENEMY_LIMITS, EnemyDefSchema } from './enemySchema.js'
import { ITEM_RINGS, SEGMENT_ITEMS, type SegmentItemDef } from './segmentItems.js'
import type { EnemyDef } from './types.js'

export const CONTENT_PARTS = ['segments', 'enemies', 'artifacts'] as const
export type ContentPart = (typeof CONTENT_PARTS)[number]

export const CONTENT_LIMITS = { items: 40, effects: 6, name: 40, id: 32 } as const

/** The numbers an item can sit on: 1 to 20 and the bull (25). */
export const BOARD_NUMBERS: readonly number[] = [...Array.from({ length: 20 }, (_, i) => i + 1), 25]

export { EFFECT_BOUNDS, EFFECT_KINDS } from './effectBounds.js'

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
const IDS = {
  artifacts: Object.keys(ARTIFACTS),
  classes: Object.keys(CLASSES),
  enemies: Object.keys(ENEMIES),
  items: Object.keys(SEGMENT_ITEMS),
}

/** An id for a piece of content of kind `own`: an id of any other kind is taken. */
const contentId = (own: 'artifacts' | 'enemies' | 'items') => {
  const taken = new Set(Object.entries(IDS).flatMap(([kind, ids]) => (kind === own ? [] : ids)))
  return z
    .string()
    .regex(/^[a-z][a-zA-Z0-9]*$/, 'Letters and digits, starting lower case')
    .max(CONTENT_LIMITS.id)
    .refine(id => !taken.has(id), 'Another kind of content has this id')
}

// A record's ids, checked here rather than as its key schema: zod reports a bad key only as "Invalid key in record"
function checkIds(ids: string[], own: 'artifacts' | 'enemies' | 'items', path: string, ctx: z.RefinementCtx): void {
  const schema = contentId(own)
  for (const id of ids)
    for (const issue of schema.safeParse(id).error?.issues ?? []) ctx.addIssue({ code: 'custom', path: [path, id], message: issue.message })
}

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
    checkIds(Object.keys(doc.items), 'items', 'items', ctx)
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

/** The enemies page's document: enemy overrides by id (a built-in id replaces it, a new one adds an enemy). */
export const EnemiesDocSchema = z
  .object({
    enemies: z
      .record(z.string(), EnemyDefSchema)
      .refine(r => Object.keys(r).length <= ENEMY_LIMITS.enemies, `At most ${ENEMY_LIMITS.enemies} enemies`),
  })
  .strict()
  .superRefine((doc, ctx) => {
    checkIds(Object.keys(doc.enemies), 'enemies', 'enemies', ctx)
    const known = (id: string) => Object.hasOwn(ENEMIES, id) || Object.hasOwn(doc.enemies, id)
    for (const [id, e] of Object.entries(doc.enemies)) {
      const intents = Array.isArray(e.pattern) ? e.pattern : [...e.pattern.moves.map(m => m.intent), e.pattern.prep, e.pattern.hard]
      for (const intent of intents)
        if (intent.kind === 'summon' && !known(intent.enemy))
          ctx.addIssue({
            code: 'custom',
            path: ['enemies', id, 'pattern'],
            message: `${intent.name} summons ${intent.enemy}, which is no enemy`,
          })
    }
  })

/** Typed as the engine's EnemyDef (readonly arrays); the schema checks it field by field. */
export type EnemiesDoc = { enemies: Record<string, EnemyDef> }

/** The Artifacts tab's document: artifact overrides by id (a built-in id replaces it, a new one adds an artifact). A class artifact stays one, and nothing else becomes one. */
export const ArtifactsDocSchema = z
  .object({
    artifacts: z
      .record(z.string(), ArtifactDefSchema)
      .refine(r => Object.keys(r).length <= ARTIFACT_LIMITS.artifacts, `At most ${ARTIFACT_LIMITS.artifacts} artifacts`),
  })
  .strict()
  .superRefine((doc, ctx) => {
    checkIds(Object.keys(doc.artifacts), 'artifacts', 'artifacts', ctx)
    for (const [id, a] of Object.entries(doc.artifacts)) {
      const classOne = isClassArtifact(id)
      if (classOne !== (a.rarity === 'class'))
        ctx.addIssue({
          code: 'custom',
          path: ['artifacts', id, 'rarity'],
          message: classOne ? 'A class artifact stays a class artifact' : 'Only the classes’ own artifacts are class artifacts',
        })
    }
  })

export type ArtifactsDoc = { artifacts: Record<string, ArtifactDef> }

/** Each part's document, by the part. */
export type PartDoc = { segments: SegmentsDoc; enemies: EnemiesDoc; artifacts: ArtifactsDoc }

export type Checked<T> = { doc: T; issues: [] } | { doc: null; issues: Issue[] }

const checked = <T>(r: z.ZodSafeParseResult<T>): Checked<T> =>
  r.success ? { doc: r.data, issues: [] } : { doc: null, issues: r.error.issues.map(i => ({ path: i.path.join('.'), message: i.message })) }

/** A document from outside (a request, a file, the database): the document, or every issue. */
export const checkSegments = (doc: unknown): Checked<SegmentsDoc> => checked(SegmentsDocSchema.safeParse(doc))
export const checkEnemies = (doc: unknown): Checked<EnemiesDoc> => checked(EnemiesDocSchema.safeParse(doc))
export const checkArtifacts = (doc: unknown): Checked<ArtifactsDoc> => checked(ArtifactsDocSchema.safeParse(doc))

export const issueText = (i: Issue): string => `${i.path}: ${i.message}`

export const EMPTY_SEGMENTS: SegmentsDoc = { items: {}, board: [] }

export const EMPTY_ENEMIES: EnemiesDoc = { enemies: {} }

export const EMPTY_ARTIFACTS: ArtifactsDoc = { artifacts: {} }

/** The saved document of each part; null: the code's content. */
export type SavedContent = { segments?: SegmentsDoc | null; enemies?: EnemiesDoc | null; artifacts?: ArtifactsDoc | null }

/** Everything a run plays with: the code's content with the saved documents over it. */
export type DungeonContent = {
  items: Record<string, SegmentItemDef>
  /** Items on the board before the first dart. */
  board: { number: number; item: string }[]
  enemies: Record<string, EnemyDef>
  artifacts: Record<string, ArtifactDef>
}

/** The code's enemies as runs play them: each shows its own sprite and appears only in the code's encounters. */
export const CODE_ENEMIES: Record<string, EnemyDef> = Object.fromEntries(
  Object.entries(ENEMIES).map(([id, e]) => [id, { ...e, sprite: id, appears: [] }]),
)

/** The code's content with the saved documents over it. */
export function resolveContent(saved: SavedContent): DungeonContent {
  const seg = saved.segments ?? EMPTY_SEGMENTS
  return {
    items: { ...SEGMENT_ITEMS, ...seg.items },
    board: seg.board,
    enemies: { ...CODE_ENEMIES, ...saved.enemies?.enemies },
    artifacts: { ...ARTIFACTS, ...saved.artifacts?.artifacts },
  }
}

export const DEFAULT_CONTENT: DungeonContent = resolveContent({})

/** What a document changes against the code: the ids it overrides, the ids it adds, and the board. */
export function segmentsDiff(doc: SegmentsDoc): { changed: string[]; added: string[]; board: boolean } {
  const ids = Object.keys(doc.items)
  return {
    changed: ids.filter(id => Object.hasOwn(SEGMENT_ITEMS, id)),
    added: ids.filter(id => !Object.hasOwn(SEGMENT_ITEMS, id)),
    board: doc.board.length > 0,
  }
}

/** The enemies a document changes and the ones it adds. */
export function enemiesDiff(doc: EnemiesDoc): { changed: string[]; added: string[] } {
  const ids = Object.keys(doc.enemies)
  return { changed: ids.filter(id => Object.hasOwn(ENEMIES, id)), added: ids.filter(id => !Object.hasOwn(ENEMIES, id)) }
}

/** The artifacts a document changes and the ones it adds. */
export function artifactsDiff(doc: ArtifactsDoc): { changed: string[]; added: string[] } {
  const ids = Object.keys(doc.artifacts)
  return { changed: ids.filter(id => Object.hasOwn(ARTIFACTS, id)), added: ids.filter(id => !Object.hasOwn(ARTIFACTS, id)) }
}
