// Minigolf course ratings (migration 112, flag minigolf.ratings.enabled). The averages are read
// from the view minigolf_counted_ratings, so a rating counts only while its player still has a
// finished, valid game on the course.
import { sql, type Kysely } from 'kysely'
import type { Database } from './schema.js'
import type { RatingStats } from '../shared/minigolf/ratings.js'
import { CourseContentSchema, parsedJson } from './minigolfCourses.js'

/** The counted ratings of each of `courseIds` that has any. */
export async function ratingStats(db: Kysely<Database>, courseIds: string[]): Promise<Map<string, RatingStats>> {
  if (courseIds.length === 0) return new Map()
  const rows = await db
    .selectFrom('minigolf_counted_ratings')
    .select(['course_id', 'stars', sql<number>`count(*)::int`.as('n')])
    .where('course_id', 'in', courseIds)
    .groupBy(['course_id', 'stars'])
    .execute()
  const stats = new Map<string, RatingStats>()
  for (const r of rows) {
    const s = stats.get(r.course_id) ?? { average: 0, count: 0, distribution: [0, 0, 0, 0, 0] }
    s.distribution[r.stars - 1] = r.n
    s.count += r.n
    s.average += r.stars * r.n
    stats.set(r.course_id, s)
  }
  for (const s of stats.values()) s.average /= s.count
  return stats
}

/** `userId`'s own stars on each of `courseIds` they rated, counted or not. */
export async function myRatings(db: Kysely<Database>, userId: string, courseIds: string[]): Promise<Map<string, number>> {
  if (courseIds.length === 0) return new Map()
  const rows = await db
    .selectFrom('minigolf_course_ratings')
    .select(['course_id', 'stars'])
    .where('user_id', '=', userId)
    .where('course_id', 'in', courseIds)
    .execute()
  return new Map(rows.map(r => [r.course_id, r.stars]))
}

/** Whether `userId` played a seat in a finished, valid game on the course: the rule to rate it (the view's, for one player). */
export async function finishedOn(db: Kysely<Database>, courseId: string, userId: string): Promise<boolean> {
  const row = await db
    .selectFrom('game_sessions as g')
    .innerJoin('game_players as p', 'p.session_id', 'g.id')
    .select('g.id')
    .where('g.game_id', '=', 'minigolf')
    .where('g.status', '=', 'finished')
    .where('g.invalidated_at', 'is', null)
    .where(sql<string>`g.config->>'course'`, '=', courseId)
    .where('p.user_id', '=', userId)
    .limit(1)
    .executeTakeFirst()
  return !!row
}

/** Sets `userId`'s rating of the course, replacing an earlier one. */
export async function setRating(db: Kysely<Database>, courseId: string, userId: string, stars: number): Promise<void> {
  await db
    .insertInto('minigolf_course_ratings')
    .values({ course_id: courseId, user_id: userId, stars })
    .onConflict(oc => oc.columns(['course_id', 'user_id']).doUpdateSet({ stars, updated_at: sql<Date>`now()` }))
    .execute()
}

export type RatedCourse = { id: string; name: string; authorName: string | null; ratings: number; stats: RatingStats | null }

/** Every course with a rating, the most rated first: the moderators' list. */
export async function ratedCourses(db: Kysely<Database>): Promise<RatedCourse[]> {
  const rows = await db
    .selectFrom('minigolf_course_ratings as r')
    .innerJoin('minigolf_courses as c', 'c.id', 'r.course_id')
    .leftJoin('user as u', 'u.id', 'c.owner_user_id')
    .select(['c.id', 'c.published', 'c.draft', 'u.name as author_name', sql<number>`count(*)::int`.as('ratings')])
    .groupBy(['c.id', 'u.name'])
    .orderBy('ratings', 'desc')
    .limit(200)
    .execute()
  const stats = await ratingStats(
    db,
    rows.map(r => r.id),
  )
  return rows.map(r => ({
    id: r.id,
    name: (parsedJson(CourseContentSchema, r.published) ?? parsedJson(CourseContentSchema, r.draft))?.name ?? '',
    authorName: r.author_name,
    ratings: r.ratings,
    stats: stats.get(r.id) ?? null,
  }))
}

export type Rater = { userId: string; name: string; stars: number; counts: boolean; updatedAt: Date }

/** Who rated the course, newest first, and whether each rating counts: for moderators only. */
export async function courseRaters(db: Kysely<Database>, courseId: string): Promise<Rater[]> {
  const rows = await db
    .selectFrom('minigolf_course_ratings as r')
    .innerJoin('user as u', 'u.id', 'r.user_id')
    .leftJoin('minigolf_counted_ratings as k', join => join.onRef('k.course_id', '=', 'r.course_id').onRef('k.user_id', '=', 'r.user_id'))
    .select(['r.user_id', 'u.name', 'r.stars', 'r.updated_at', sql<boolean>`k.user_id IS NOT NULL`.as('counts')])
    .where('r.course_id', '=', courseId)
    .orderBy('r.updated_at', 'desc')
    .execute()
  return rows.map(r => ({ userId: r.user_id, name: r.name, stars: r.stars, counts: r.counts, updatedAt: r.updated_at }))
}

/** A moderator removes one player's rating of a course, with an admin_audit row in the same transaction; 'missing' if there is none. */
export async function removeRating(
  db: Kysely<Database>,
  adminId: string,
  courseId: string,
  userId: string,
  reason: string,
): Promise<'ok' | 'missing'> {
  return db.transaction().execute(async trx => {
    const row = await trx
      .deleteFrom('minigolf_course_ratings')
      .where('course_id', '=', courseId)
      .where('user_id', '=', userId)
      .returning('stars')
      .executeTakeFirst()
    if (!row) return 'missing'
    await trx
      .insertInto('admin_audit')
      .values({
        admin_user_id: adminId,
        action: 'minigolf.rating.remove',
        target: courseId,
        detail: JSON.stringify({ userId, stars: row.stars, reason }),
      })
      .execute()
    return 'ok'
  })
}
