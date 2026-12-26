// Courses and holes the editor drafts and publishes. A game reads the published course at
// start (publishedCourse/publishedOfficialHoles); the editor reads and writes drafts.
import { sql, type ExpressionBuilder, type Kysely } from 'kysely'
import { ulid } from 'ulid'
import { z } from 'zod'
import type { Database } from './schema.js'
import { holeChecks, type Check } from '../shared/minigolf/checks.js'
import { holeSchema } from '../shared/minigolf/holeSchema.js'
import { greenhornCourse } from '../shared/minigolf/courses/greenhorn.js'
import { kingfisherCourse } from '../shared/minigolf/courses/kingfisher.js'
import type { Course, Hole } from '../shared/minigolf/types.js'
import { COURSE_TEXT_MAX } from '../shared/minigolf/limits.js'

/** official: admin-made. private: a player's draft or unpublished course. public: a player's published course. */
export type CourseVisibility = 'official' | 'private' | 'friends' | 'public'
/** Who a player's published course is for. */
export type SharedVisibility = 'friends' | 'public'

/** Who is asking: `userCourses` is minigolf.userCourses.enabled for them (an admin always may), `ratings` minigolf.ratings.enabled; `friendIds` their accepted friends. */
export type CourseViewer = { id: string; admin: boolean; userCourses: boolean; ratings: boolean; friendIds: ReadonlySet<string> }

export type CourseContent = { name: string; description: string; difficulty: 1 | 2 | 3; holeIds: string[] }
export type CourseRow = {
  id: string
  ownerUserId: string | null
  visibility: CourseVisibility
  /** The owner's display name; null for an official course. */
  authorName: string | null
  published: CourseContent | null
  draft: CourseContent | null
  version: number
  updatedAt: Date
  publishedAt: Date | null
  /** Why a moderator took the course out of play; while set, its author cannot publish it. */
  moderation: { reason: string; at: Date } | null
}
export type HoleRow = {
  id: string
  ownerUserId: string | null
  published: Hole | null
  draft: Hole | null
  version: number
  updatedAt: Date
  publishedAt: Date | null
}

// JSON columns are read defensively: a value that doesn't parse reads as absent (lobbies.ts's pattern)
export const CourseContentSchema = z.object({
  name: z.string(),
  description: z.string(),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  holeIds: z.array(z.string()),
}) satisfies z.ZodType<CourseContent>

export function parsedJson<T>(schema: z.ZodType<T>, value: unknown): T | null {
  if (value === null || value === undefined) return null
  const r = schema.safeParse(value)
  return r.success ? r.data : null
}

/** The holes a course's contents (its draft, its published, …) use. */
function holeIdsOf(...contents: unknown[]): Set<string> {
  return new Set(contents.flatMap(c => parsedJson(CourseContentSchema, c)?.holeIds ?? []))
}

/** A course's or a hole's row: both tables have these columns. */
type DbRow = {
  id: string
  owner_user_id: string | null
  published: unknown
  draft: unknown
  version: number
  updated_at: Date
  published_at: Date | null
}

/** A course row; `author_name` is there only on the reads that join the owner (listCourses, getCourse). */
type CourseDbRow = DbRow & {
  visibility: CourseVisibility
  author_name?: string | null
  moderation_reason?: string | null
  moderated_at?: Date | null
}

function toCourseRow(r: CourseDbRow): CourseRow {
  return {
    id: r.id,
    ownerUserId: r.owner_user_id,
    visibility: r.visibility,
    authorName: r.author_name ?? null,
    published: parsedJson(CourseContentSchema, r.published),
    draft: parsedJson(CourseContentSchema, r.draft),
    version: r.version,
    updatedAt: r.updated_at,
    publishedAt: r.published_at,
    moderation:
      r.moderation_reason !== null && r.moderation_reason !== undefined && r.moderated_at
        ? { reason: r.moderation_reason, at: r.moderated_at }
        : null,
  }
}

function toHoleRow(r: DbRow): HoleRow {
  return {
    id: r.id,
    ownerUserId: r.owner_user_id,
    published: parsedJson(holeSchema, r.published),
    draft: parsedJson(holeSchema, r.draft),
    version: r.version,
    updatedAt: r.updated_at,
    publishedAt: r.published_at,
  }
}

/**
 * Whether `v` may read the course. User courses need the flag; their drafts are the owner's; a
 * published one is everyone's when public, the owner's friends' when friends. The SQL is `readableCourse`.
 */
export function canReadCourse(row: Pick<CourseRow, 'ownerUserId' | 'published' | 'visibility'>, v: CourseViewer): boolean {
  if (v.admin) return true
  if (row.ownerUserId === null) return row.published !== null
  if (!v.userCourses) return false
  if (row.ownerUserId === v.id) return true
  return row.published !== null && (row.visibility === 'public' || (row.visibility === 'friends' && v.friendIds.has(row.ownerUserId)))
}

/** Whether `v` may change the course: an admin any, the flag's players their own. */
export const canWriteCourse = (ownerUserId: string | null, v: CourseViewer): boolean =>
  v.admin || (v.userCourses && ownerUserId !== null && ownerUserId === v.id)

/** Whether `v` may change the hole: the same rule as for a course of the same owner. */
export const canWriteHole = (row: Pick<HoleRow, 'ownerUserId'>, v: CourseViewer): boolean => canWriteCourse(row.ownerUserId, v)

/**
 * Whether `v` may read the hole: an admin any, the flag's players their own, and anyone the
 * published hole of a course they can read. Never more than the course rule gives.
 */
export async function canReadHole(db: Kysely<Database>, row: Pick<HoleRow, 'id' | 'ownerUserId'>, v: CourseViewer): Promise<boolean> {
  return v.admin || (v.userCourses && row.ownerUserId === v.id) || (await holeInReadableCourse(db, row.id, v))
}

/** Whether `v` sees the course's draft (and its holes' drafts). */
export const seesDraft = (ownerUserId: string | null, v: CourseViewer): boolean => v.admin || (ownerUserId !== null && ownerUserId === v.id)

const courseSelect = (db: Kysely<Database>) =>
  db.selectFrom('minigolf_courses as c').leftJoin('user as u', 'u.id', 'c.owner_user_id').selectAll('c').select('u.name as author_name')

export function visibleTo(row: CourseRow, v: CourseViewer): CourseRow {
  return seesDraft(row.ownerUserId, v) ? row : { ...row, draft: null }
}

/** The SQL of `canReadCourse`, for a query over `minigolf_courses as c`. */
export function readableCourse(eb: ExpressionBuilder<Database & { c: Database['minigolf_courses'] }, 'c'>, v: CourseViewer) {
  if (v.admin) return eb.val(true)
  const friends = [...v.friendIds]
  return eb.or([
    eb.and([eb('c.owner_user_id', 'is', null), eb('c.published', 'is not', null)]),
    ...(v.userCourses
      ? [
          eb('c.owner_user_id', '=', v.id),
          eb.and([eb('c.published', 'is not', null), eb('c.visibility', '=', 'public')]),
          ...(friends.length > 0
            ? [eb.and([eb('c.published', 'is not', null), eb('c.visibility', '=', 'friends'), eb('c.owner_user_id', 'in', friends)])]
            : []),
        ]
      : []),
  ])
}

/** The courses `v` may read, oldest first; a draft only for its owner and admins. */
export async function listCourses(db: Kysely<Database>, v: CourseViewer): Promise<CourseRow[]> {
  const rows = await courseSelect(db)
    .where(eb => readableCourse(eb, v))
    .orderBy('c.created_at')
    .execute()
  return rows.map(r => visibleTo(toCourseRow(r), v))
}

/** `ownerId`'s courses (null: the official ones), newest edit first, with the games started on each. */
export async function ownedCourses(db: Kysely<Database>, ownerId: string | null): Promise<(CourseRow & { plays: number })[]> {
  const rows = await courseSelect(db)
    .select(
      sql<number>`(SELECT count(*)::int FROM game_sessions g WHERE g.game_id = 'minigolf' AND g.config->>'course' = c.id)`.as('plays'),
    )
    .where('c.owner_user_id', ownerId === null ? 'is' : '=', ownerId)
    .orderBy('c.updated_at', 'desc')
    .execute()
  return rows.map(r => ({ ...toCourseRow(r), plays: r.plays }))
}

/** The published official courses (the game picker's list). */
export async function listOfficialCourses(db: Kysely<Database>): Promise<CourseRow[]> {
  const rows = await courseSelect(db)
    .where('c.owner_user_id', 'is', null)
    .where('c.published', 'is not', null)
    .orderBy('c.created_at')
    .execute()
  return rows.map(toCourseRow)
}

/** The course, whoever it belongs to: callers check `canReadCourse` and use `visibleTo`. */
export async function getCourse(db: Kysely<Database>, id: string): Promise<CourseRow | undefined> {
  const row = await courseSelect(db).where('c.id', '=', id).executeTakeFirst()
  return row ? toCourseRow(row) : undefined
}

export async function getHole(db: Kysely<Database>, id: string): Promise<HoleRow | undefined> {
  const row = await db.selectFrom('minigolf_holes').selectAll().where('id', '=', id).executeTakeFirst()
  return row ? toHoleRow(row) : undefined
}

/** The hole library: every hole (or just `ownerId`'s, null the official ones), how many courses (draft or published) use it, newest edit first. */
export async function listHoles(
  db: Kysely<Database>,
  opts: { search?: string; ownerId?: string | null } = {},
): Promise<(HoleRow & { usedBy: number })[]> {
  let holes = db.selectFrom('minigolf_holes').selectAll().orderBy('updated_at', 'desc')
  if (opts.ownerId !== undefined) holes = holes.where('owner_user_id', opts.ownerId === null ? 'is' : '=', opts.ownerId)
  const [holeRows, courseRows] = await Promise.all([
    holes.execute(),
    db.selectFrom('minigolf_courses').select(['draft', 'published']).execute(),
  ])
  const usedBy = new Map<string, number>()
  for (const c of courseRows) for (const id of holeIdsOf(c.draft, c.published)) usedBy.set(id, (usedBy.get(id) ?? 0) + 1)
  const search = opts.search?.trim().toLowerCase()
  return holeRows
    .map(r => ({ ...toHoleRow(r), usedBy: usedBy.get(r.id) ?? 0 }))
    .filter(h => !search || (h.draft?.name ?? h.published?.name ?? '').toLowerCase().includes(search))
}

/** The ids of the holes that have a draft (a course using one has changes to publish). */
export async function draftedHoleIds(db: Kysely<Database>): Promise<Set<string>> {
  const rows = await db.selectFrom('minigolf_holes').select('id').where('draft', 'is not', null).execute()
  return new Set(rows.map(r => r.id))
}

/** A new course, draft only (not yet published): official, or a player's private one. */
export async function createCourse(db: Kysely<Database>, content: CourseContent, ownerId: string | null = null): Promise<CourseRow> {
  const row = await db
    .insertInto('minigolf_courses')
    .values({ id: ulid(), owner_user_id: ownerId, visibility: ownerId ? 'private' : 'official', draft: JSON.stringify(content) })
    .returningAll()
    .executeTakeFirstOrThrow()
  return toCourseRow(row)
}

/** A new hole, draft only (not yet published); the hole's own id is the row id. */
/** A new draft course of `ownerId`'s (null: official) with a copy of each of `holes`, in one transaction. */
export async function copyCourse(db: Kysely<Database>, content: CourseContent, holes: Hole[], ownerId: string | null): Promise<CourseRow> {
  return db.transaction().execute(async trx => {
    const copies = holes.map(h => ({ ...h, id: ulid() }))
    for (const h of copies) await createHole(trx, h, ownerId)
    const name = `${content.name} (copy)`.slice(0, COURSE_TEXT_MAX.name)
    return createCourse(trx, { ...content, name, holeIds: copies.map(h => h.id) }, ownerId)
  })
}

export async function createHole(db: Kysely<Database>, hole: Hole, ownerId: string | null = null): Promise<HoleRow> {
  const row = await db
    .insertInto('minigolf_holes')
    .values({ id: hole.id, owner_user_id: ownerId, draft: JSON.stringify(hole) })
    .returningAll()
    .executeTakeFirstOrThrow()
  return toHoleRow(row)
}

/** How many courses, published ones among them, and holes `ownerId` has. shortcut: callers count then insert, so concurrent creates can overshoot a cap by one; fine for soft caps. */
export async function ownedCounts(db: Kysely<Database>, ownerId: string): Promise<{ courses: number; published: number; holes: number }> {
  const [courses, holes] = await Promise.all([
    db.selectFrom('minigolf_courses').select(['published']).where('owner_user_id', '=', ownerId).execute(),
    db
      .selectFrom('minigolf_holes')
      .select(eb => eb.fn.countAll<string>().as('n'))
      .where('owner_user_id', '=', ownerId)
      .executeTakeFirstOrThrow(),
  ])
  return { courses: courses.length, published: courses.filter(c => c.published !== null).length, holes: Number(holes.n) }
}

/** The ids among `holeIds` that don't exist or aren't `ownerId`'s (null: official): a course only uses its owner's holes. */
export async function foreignHoleIds(db: Kysely<Database>, ownerId: string | null, holeIds: string[]): Promise<string[]> {
  if (holeIds.length === 0) return []
  const mine = await db
    .selectFrom('minigolf_holes')
    .select('id')
    .where('id', 'in', holeIds)
    .where('owner_user_id', ownerId === null ? 'is' : '=', ownerId)
    .execute()
  const own = new Set(mine.map(r => r.id))
  return holeIds.filter(id => !own.has(id))
}

/** Whether a published course `v` may read uses the hole (then `v` may read its published content). */
async function holeInReadableCourse(db: Kysely<Database>, holeId: string, v: CourseViewer): Promise<boolean> {
  const rows = await courseSelect(db)
    .where(sql<boolean>`c.published->'holeIds' @> ${JSON.stringify([holeId])}::jsonb`)
    .execute()
  return rows.some(r => canReadCourse(toCourseRow(r), v))
}

/** Overwrites the draft if `version` is still current (optimistic concurrency), bumping it. */
async function saveDraft(
  db: Kysely<Database>,
  table: 'minigolf_courses' | 'minigolf_holes',
  id: string,
  version: number,
  draft: CourseContent | Hole,
): Promise<DbRow | 'conflict' | 'missing'> {
  const row = await db
    .updateTable(table)
    .set({ draft: JSON.stringify(draft), version: sql<number>`version + 1`, updated_at: sql<Date>`now()` })
    .where('id', '=', id)
    .where('version', '=', version)
    .returningAll()
    .executeTakeFirst()
  if (row) return row
  return (await db.selectFrom(table).select('id').where('id', '=', id).executeTakeFirst()) ? 'conflict' : 'missing'
}

export async function saveCourseDraft(
  db: Kysely<Database>,
  id: string,
  version: number,
  content: CourseContent,
): Promise<CourseRow | 'conflict' | 'missing'> {
  const row = await saveDraft(db, 'minigolf_courses', id, version, content)
  // Read again for the author's name, which the update doesn't return
  return typeof row === 'string' ? row : ((await getCourse(db, id)) ?? 'missing')
}

export async function saveHoleDraft(
  db: Kysely<Database>,
  id: string,
  version: number,
  hole: Hole,
): Promise<HoleRow | 'conflict' | 'missing'> {
  const row = await saveDraft(db, 'minigolf_holes', id, version, hole)
  return typeof row === 'string' ? row : toHoleRow(row)
}

/**
 * Checks the course and every hole its content (draft, else published) uses; if any has a
 * blocking error, refuses and changes nothing. Otherwise copies each hole's draft to published
 * (holes with no draft are left as they are) and then the course's, clearing both drafts.
 */
export async function publishCourse(
  db: Kysely<Database>,
  id: string,
  shareWith: SharedVisibility = 'public',
): Promise<{ ok: true; course: CourseRow } | { ok: false; problems: { holeId: string; checks: Check[] }[] } | 'missing'> {
  return db.transaction().execute(async trx => {
    const courseRow = await trx.selectFrom('minigolf_courses').selectAll().where('id', '=', id).forUpdate().executeTakeFirst()
    if (!courseRow) return 'missing'
    const course = toCourseRow(courseRow)
    const content = course.draft ?? course.published
    if (!content) return { ok: true, course }
    // A problem with the course itself has no hole: holeId ''
    if (content.holeIds.length === 0)
      return { ok: false, problems: [{ holeId: '', checks: [{ level: 'error', message: 'Add at least one hole' }] }] }

    const holeRows = new Map<string, HoleRow>()
    const problems: { holeId: string; checks: Check[] }[] = []
    // Sorted so two publishes sharing holes always lock them in the same order, never deadlocking
    for (const holeId of [...content.holeIds].sort()) {
      const holeDbRow = await trx.selectFrom('minigolf_holes').selectAll().where('id', '=', holeId).forUpdate().executeTakeFirst()
      if (!holeDbRow) {
        problems.push({ holeId, checks: [{ level: 'error', message: 'Hole no longer exists' }] })
        continue
      }
      if (holeDbRow.owner_user_id !== course.ownerUserId) {
        problems.push({
          holeId,
          checks: [{ level: 'error', message: "A course can only use its owner's holes (official: admin-made ones)" }],
        })
        continue
      }
      const holeRow = toHoleRow(holeDbRow)
      holeRows.set(holeId, holeRow)
      const holeContent = holeRow.draft ?? holeRow.published
      if (!holeContent) {
        problems.push({ holeId, checks: [{ level: 'error', message: 'Hole has no content' }] })
        continue
      }
      const checks = holeChecks(holeContent)
      if (checks.some(c => c.level === 'error')) problems.push({ holeId, checks })
    }
    if (problems.length > 0) return { ok: false, problems }

    for (const [holeId, holeRow] of holeRows) {
      if (holeRow.draft !== null) {
        await trx
          .updateTable('minigolf_holes')
          .set({
            published: JSON.stringify(holeRow.draft),
            draft: null,
            version: sql<number>`version + 1`,
            published_at: sql<Date>`now()`,
            updated_at: sql<Date>`now()`,
          })
          .where('id', '=', holeId)
          .execute()
      }
    }
    const updatedCourse = await trx
      .updateTable('minigolf_courses')
      .set({
        published: JSON.stringify(content),
        draft: null,
        visibility: course.ownerUserId === null ? 'official' : shareWith,
        version: sql<number>`version + 1`,
        published_at: sql<Date>`now()`,
        updated_at: sql<Date>`now()`,
      })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow()
    return { ok: true, course: toCourseRow(updatedCourse) }
  })
}

/**
 * Clears the course's draft, and the drafts of its published holes (draft, else published) that
 * no other course uses, in its draft or published. A never-published course or hole has only its
 * draft, so it is left as it is.
 */
export async function discardCourseDraft(db: Kysely<Database>, id: string): Promise<CourseRow | 'missing'> {
  return db.transaction().execute(async trx => {
    const courseRow = await trx.selectFrom('minigolf_courses').selectAll().where('id', '=', id).forUpdate().executeTakeFirst()
    if (!courseRow) return 'missing'
    const course = toCourseRow(courseRow)
    if (course.published === null) return course
    const holeIds = (course.draft ?? course.published).holeIds

    const updated = await trx
      .updateTable('minigolf_courses')
      .set({ draft: null, version: sql<number>`version + 1`, updated_at: sql<Date>`now()` })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow()

    if (holeIds.length > 0) {
      const others = await trx.selectFrom('minigolf_courses').select(['draft', 'published']).where('id', '!=', id).execute()
      const stillUsed = holeIdsOf(...others.flatMap(c => [c.draft, c.published]))
      const toClear = holeIds.filter(holeId => !stillUsed.has(holeId)).sort()
      if (toClear.length > 0) {
        // Locked in id order first, as publishCourse does, so a discard and a publish never deadlock
        await trx.selectFrom('minigolf_holes').select('id').where('id', 'in', toClear).orderBy('id').forUpdate().execute()
        await trx
          .updateTable('minigolf_holes')
          .set({ draft: null, version: sql<number>`version + 1`, updated_at: sql<Date>`now()` })
          .where('id', 'in', toClear)
          .where('draft', 'is not', null)
          .where('published', 'is not', null)
          .execute()
      }
    }
    return toCourseRow(updated)
  })
}

/** Takes the course out of play: its published content becomes its draft (unless it has one), so
 *  nothing is lost and Publish brings it back. Its holes stay as they are. A moderator's
 *  `moderationReason` is kept on the course, and blocks Publish until it is allowed. */
export async function unpublishCourse(db: Kysely<Database>, id: string, moderationReason?: string): Promise<CourseRow | 'missing'> {
  const row = await db
    .updateTable('minigolf_courses')
    .set({
      draft: sql`COALESCE(draft, published)`,
      published: null,
      visibility: sql<CourseVisibility>`CASE WHEN owner_user_id IS NULL THEN 'official' ELSE 'private' END`,
      published_at: null,
      ...(moderationReason !== undefined && { moderation_reason: moderationReason, moderated_at: sql<Date>`now()` }),
      version: sql<number>`version + 1`,
      updated_at: sql<Date>`now()`,
    })
    .where('id', '=', id)
    .returningAll()
    .executeTakeFirst()
  return row ? toCourseRow(row) : 'missing'
}

/** Deletes the hole unless a course (draft or published) still uses it. */
export async function deleteHole(db: Kysely<Database>, id: string): Promise<'deleted' | 'in-use' | 'missing'> {
  return db.transaction().execute(async trx => {
    const hole = await trx.selectFrom('minigolf_holes').select('id').where('id', '=', id).forUpdate().executeTakeFirst()
    if (!hole) return 'missing'
    const courses = await trx.selectFrom('minigolf_courses').select(['draft', 'published']).execute()
    if (holeIdsOf(...courses.flatMap(c => [c.draft, c.published])).has(id)) return 'in-use'
    await trx.deleteFrom('minigolf_holes').where('id', '=', id).execute()
    return 'deleted'
  })
}

export async function deleteCourse(db: Kysely<Database>, id: string): Promise<boolean> {
  const result = await db.deleteFrom('minigolf_courses').where('id', '=', id).executeTakeFirst()
  return result.numDeletedRows > 0n
}

/**
 * A published course's name and holes, for a game to copy at start. Reads the course and its
 * holes in one REPEATABLE READ transaction, so a game started during a publish sees the course
 * whole, either before or after it. Undefined if the course doesn't exist or was never published.
 */
export async function publishedCourse(db: Kysely<Database>, id: string): Promise<{ name: string; holes: Hole[] } | undefined> {
  return db
    .transaction()
    .setIsolationLevel('repeatable read')
    .execute(async trx => {
      const courseRow = await trx.selectFrom('minigolf_courses').selectAll().where('id', '=', id).executeTakeFirst()
      if (!courseRow) return undefined
      const content = toCourseRow(courseRow).published
      if (!content) return undefined
      if (content.holeIds.length === 0) return { name: content.name, holes: [] }
      const holeRows = await trx.selectFrom('minigolf_holes').selectAll().where('id', 'in', content.holeIds).execute()
      const byId = new Map(holeRows.map(r => [r.id, toHoleRow(r)]))
      const holes = content.holeIds.flatMap(holeId => {
        const hole = byId.get(holeId)?.published
        return hole ? [hole] : []
      })
      return { name: content.name, holes }
    })
}

/** Every published hole of every published official course (for the "Mixed course" pool). */
export async function publishedOfficialHoles(db: Kysely<Database>): Promise<Hole[]> {
  const courseRows = await db
    .selectFrom('minigolf_courses')
    .select('published')
    .where('visibility', '=', 'official')
    .where('published', 'is not', null)
    .execute()
  const holeIds = holeIdsOf(...courseRows.map(c => c.published))
  if (holeIds.size === 0) return []
  const holeRows = await db
    .selectFrom('minigolf_holes')
    .selectAll()
    .where('id', 'in', [...holeIds])
    .execute()
  return holeRows.flatMap(r => {
    const hole = toHoleRow(r).published
    return hole ? [hole] : []
  })
}

type Seed = { course: Course; description: string; difficulty: CourseContent['difficulty'] }

/** The code courses seeded as official courses, published. */
const OFFICIAL_SEEDS: readonly Seed[] = [
  { course: greenhornCourse, description: 'Nine friendly holes, each with one new trick to learn.', difficulty: 1 },
  { course: kingfisherCourse, description: 'Nine classic holes that reward a true line and the right weight.', difficulty: 2 },
]

/** A course shipped with the code: it can be unpublished, not deleted (seeding would bring it back). */
export const isBuiltInCourse = (id: string): boolean => OFFICIAL_SEEDS.some(s => s.course.id === id)

/** Seeds each official code course once: a course whose id is already in the table is left alone.
 *  Tests pass their own `seeds`. */
export async function seedOfficialCourses(db: Kysely<Database>, seeds: readonly Seed[] = OFFICIAL_SEEDS): Promise<void> {
  const existing = new Set((await db.selectFrom('minigolf_courses').select('id').execute()).map(r => r.id))
  await db.transaction().execute(async trx => {
    for (const { course, description, difficulty } of seeds) {
      if (existing.has(course.id)) continue
      for (const hole of course.holes) {
        await trx
          .insertInto('minigolf_holes')
          .values({ id: hole.id, owner_user_id: null, published: JSON.stringify(hole), published_at: sql<Date>`now()` })
          .onConflict(oc => oc.column('id').doNothing())
          .execute()
      }
      const content: CourseContent = { name: course.name, description, difficulty, holeIds: course.holes.map(h => h.id) }
      await trx
        .insertInto('minigolf_courses')
        .values({
          id: course.id,
          owner_user_id: null,
          visibility: 'official',
          published: JSON.stringify(content),
          published_at: sql<Date>`now()`,
        })
        .onConflict(oc => oc.column('id').doNothing())
        .execute()
    }
  })
}
