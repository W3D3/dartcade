// The published courses a player can pick, as cards: the course picker's lists, the Browse page's
// filtered and paged search, and a course's card for its preview. Who sees what is listCourses'
// rule (canReadCourse), narrowed to published courses, so a draft or a stranger's friends-only
// course never shows.
import { sql, type ExpressionBuilder, type Kysely, type SqlBool } from 'kysely'
import type { Database } from './schema.js'
import { CourseContentSchema, parsedJson, readableCourse, type CourseContent, type CourseViewer } from './minigolfCourses.js'
import { holeSchema } from '../shared/minigolf/holeSchema.js'
import type { Hole } from '../shared/minigolf/types.js'
import { RATING_MIN_COUNT } from '../shared/minigolf/ratings.js'

/** Whose course it is, from the viewer's side. */
export type CourseSource = 'official' | 'mine' | 'friends' | 'community'
export type CatalogSort = 'popular' | 'newest' | 'name' | 'recent' | 'rating'

export type CatalogFilter = {
  source?: CourseSource
  /** Part of the course's name or its author's. */
  search?: string
  difficulty?: CourseContent['difficulty']
  minHoles?: number
  maxHoles?: number
  /** Every one of these must be on some hole (courseFeatures' names). */
  features?: string[]
  played?: boolean
  /** Only courses whose shown average (RATING_MIN_COUNT ratings that count and up) is at least this. */
  minRating?: number
  sort?: CatalogSort
  limit?: number
  offset?: number
  ids?: string[]
}

export type CourseCard = {
  id: string
  ownerUserId: string | null
  source: CourseSource
  name: string
  description: string
  difficulty: CourseContent['difficulty']
  authorName: string | null
  holeCount: number
  par: number
  /** Games started on the course. */
  plays: number
  publishedAt: Date | null
  /** When the viewer last had a seat in a game on it; null if never. */
  lastPlayedAt: Date | null
  features: string[]
  /** Its first published hole. */
  thumbnail: Hole | null
}

type Eb = ExpressionBuilder<Database & { c: Database['minigolf_courses'] }, 'c'>

const courseHoleIds = sql`(SELECT jsonb_array_elements_text(c.published->'holeIds'))`
const holeCount = sql<number>`jsonb_array_length(c.published->'holeIds')`
const par = sql<number>`(SELECT coalesce(sum((h.published->>'par')::int), 0)::int FROM minigolf_holes h WHERE h.id IN ${courseHoleIds})`
const plays = sql<number>`(SELECT count(*)::int FROM game_sessions g WHERE g.game_id = 'minigolf' AND g.config->>'course' = c.id)`
/** The shown average of the ratings that count; null below RATING_MIN_COUNT of them. */
const ratingAverage = sql<number | null>`(SELECT CASE WHEN count(*) >= ${RATING_MIN_COUNT} THEN avg(r.stars) END
  FROM minigolf_counted_ratings r WHERE r.course_id = c.id)`
const ratingCount = sql<number>`(SELECT count(*)::int FROM minigolf_counted_ratings r WHERE r.course_id = c.id)`
const lastPlayed = (userId: string) =>
  sql<Date | null>`(SELECT max(g.created_at) FROM game_sessions g JOIN game_players p ON p.session_id = g.id
    WHERE g.game_id = 'minigolf' AND g.config->>'course' = c.id AND p.user_id = ${userId})`

/**
 * What a course's holes have besides felt: each kind of element a hole lists (walls, bumpers,
 * slopes, terrain) and each item kind (an item is `{ <kind>: … }`), so a new item kind filters
 * without a change here.
 */
const courseFeatures = sql<string[]>`ARRAY(
  SELECT DISTINCT f FROM minigolf_holes h, LATERAL (
    SELECT e.k AS f FROM jsonb_each(h.published) AS e(k, v)
      WHERE e.k IN ('walls', 'bumpers', 'slopes', 'terrain') AND jsonb_typeof(e.v) = 'array' AND jsonb_array_length(e.v) > 0
    UNION
    SELECT jsonb_object_keys(i) FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(h.published->'items') = 'array' THEN h.published->'items' ELSE '[]'::jsonb END) AS i
      WHERE jsonb_typeof(i) = 'object'
  ) AS fs
  WHERE h.id IN ${courseHoleIds} AND h.published IS NOT NULL
  ORDER BY f)`

const like = (s: string) => `%${s.replace(/[\\%_]/g, '\\$&')}%`

function sourceWhere(eb: Eb, source: CourseSource, v: CourseViewer) {
  const friends = [...v.friendIds]
  switch (source) {
    case 'official':
      return eb('c.owner_user_id', 'is', null)
    case 'mine':
      return eb('c.owner_user_id', '=', v.id)
    case 'friends':
      return friends.length > 0 ? eb('c.owner_user_id', 'in', friends) : eb.val(false)
    case 'community':
      return eb.and([
        eb('c.owner_user_id', 'is not', null),
        eb('c.owner_user_id', '!=', v.id),
        ...(friends.length > 0 ? [eb('c.owner_user_id', 'not in', friends)] : []),
      ])
  }
}

/** The published courses `v` may read that match `f`, without paging. */
function matching(db: Kysely<Database>, v: CourseViewer, f: Omit<CatalogFilter, 'sort' | 'limit' | 'offset'>) {
  const { source, ids, difficulty, minHoles, maxHoles, features, played, minRating } = f
  const search = f.search?.trim()
  let q = db
    .selectFrom('minigolf_courses as c')
    .leftJoin('user as u', 'u.id', 'c.owner_user_id')
    .where('c.published', 'is not', null)
    .where(eb => readableCourse(eb, v))
  if (source) q = q.where(eb => sourceWhere(eb, source, v))
  if (ids) q = q.where('c.id', 'in', ids.length > 0 ? ids : [''])
  if (search) q = q.where(sql<SqlBool>`(c.published->>'name' ILIKE ${like(search)} OR u.name ILIKE ${like(search)})`)
  if (difficulty !== undefined) q = q.where(sql<SqlBool>`(c.published->>'difficulty')::int = ${difficulty}`)
  if (minHoles !== undefined) q = q.where(sql<SqlBool>`${holeCount} >= ${minHoles}`)
  if (maxHoles !== undefined) q = q.where(sql<SqlBool>`${holeCount} <= ${maxHoles}`)
  if (features?.length) q = q.where(sql<SqlBool>`${courseFeatures} @> ${sql.val(features)}::text[]`)
  if (minRating !== undefined) q = q.where(sql<SqlBool>`${ratingAverage} >= ${minRating}`)
  if (played !== undefined) q = q.where(sql<SqlBool>`${lastPlayed(v.id)} IS ${played ? sql`NOT NULL` : sql`NULL`}`)
  return q
}

const sourceOf = (ownerUserId: string | null, v: CourseViewer): CourseSource =>
  ownerUserId === null ? 'official' : ownerUserId === v.id ? 'mine' : v.friendIds.has(ownerUserId) ? 'friends' : 'community'

/** One page of the matching courses as cards, and how many match in all. */
export async function catalogCourses(
  db: Kysely<Database>,
  v: CourseViewer,
  f: CatalogFilter = {},
): Promise<{ courses: CourseCard[]; total: number }> {
  const { sort = 'popular', limit = 24, offset = 0, ...filter } = f
  const page = matching(db, v, filter)
    .select(['c.id', 'c.owner_user_id', 'c.published', 'c.published_at', 'u.name as author_name'])
    .select([holeCount.as('hole_count'), par.as('par'), plays.as('plays'), lastPlayed(v.id).as('last_played')])
    .$call(q => {
      if (sort === 'newest') return q.orderBy('c.published_at', 'desc')
      if (sort === 'name') return q.orderBy(sql`lower(c.published->>'name')`)
      if (sort === 'recent') return q.orderBy(sql`last_played DESC NULLS LAST`).orderBy('plays', 'desc')
      if (sort === 'rating')
        return q
          .orderBy(sql`${ratingAverage} DESC NULLS LAST`)
          .orderBy(sql`${ratingCount} DESC`)
          .orderBy('plays', 'desc')
      return q.orderBy('plays', 'desc').orderBy('c.published_at', 'desc')
    })
    .orderBy('c.id')
    .limit(limit)
    .offset(offset)
  const [rows, count] = await Promise.all([
    page.execute(),
    matching(db, v, filter)
      .select(eb => eb.fn.countAll<string>().as('n'))
      .executeTakeFirstOrThrow(),
  ])
  const ids = rows.map(r => r.id)
  const extras = ids.length
    ? await db
        .selectFrom('minigolf_courses as c')
        .select(['c.id', courseFeatures.as('features')])
        .select(sql`(SELECT h.published FROM minigolf_holes h WHERE h.id = c.published->'holeIds'->>0)`.as('thumbnail'))
        .where('c.id', 'in', ids)
        .execute()
    : []
  const byId = new Map(extras.map(e => [e.id, e]))
  const courses = rows.flatMap(r => {
    const content = parsedJson(CourseContentSchema, r.published)
    if (!content) return []
    const extra = byId.get(r.id)
    return [
      {
        id: r.id,
        ownerUserId: r.owner_user_id,
        source: sourceOf(r.owner_user_id, v),
        name: content.name,
        description: content.description,
        difficulty: content.difficulty,
        authorName: r.author_name,
        holeCount: r.hole_count,
        par: r.par,
        plays: r.plays,
        publishedAt: r.published_at,
        lastPlayedAt: r.last_played,
        features: extra?.features ?? [],
        thumbnail: parsedJson(holeSchema, extra?.thumbnail),
      },
    ]
  })
  return { courses, total: Number(count.n) }
}

/** The features on any course `v` could find in `source` (every source when unset): the Browse page's filter chips. */
export async function catalogFeatures(db: Kysely<Database>, v: CourseViewer, source?: CourseSource): Promise<string[]> {
  const rows = await db
    .selectFrom(
      matching(db, v, { source })
        .select(sql<string>`unnest(${courseFeatures})`.as('f'))
        .as('fs'),
    )
    .select('fs.f')
    .distinct()
    .orderBy('fs.f')
    .execute()
  return rows.map(r => r.f)
}
