// Minigolf course ratings (flag minigolf.ratings.enabled, schema/api-v1.yaml): the calls, the
// labels and the rate prompt's memory. The server leaves every rating field out while the flag is
// off for the viewer, so a missing `canRate` or `rating` means: show nothing.
import { api } from '$lib/api'
import type { components } from '$lib/api/schema'
import { plural } from '$lib/fmt'
import { readFlag, writeFlag } from '$lib/storage'

export { RATING_MIN_COUNT } from '$shared/minigolf/ratings'
export type CourseRating = components['schemas']['MinigolfRating']
export type RatingStats = components['schemas']['MinigolfRatingStats']
export type RatedCourse = components['schemas']['MinigolfRatedCourseList']['courses'][number]
export type Rater = components['schemas']['MinigolfRaterList']['ratings'][number]

export const fmtAverage = (average: number): string => average.toFixed(1)

/** "4.3 (28)": what a card shows. */
export const ratingLabel = (r: CourseRating): string => `${fmtAverage(r.average)} (${r.count})`

/** "4.3 · 28 ratings", for a screen reader or a wider line. */
export const ratingSentence = (r: CourseRating): string => `${fmtAverage(r.average)} out of 5, ${plural(r.count, 'rating')}`

/** Where the viewer stands with a course: may they rate it, and what they gave it. */
export type RateState = { canRate: boolean; myRating: number | null }

/** The viewer's rating state for the course; null while ratings are off for them or it couldn't be read. */
export async function loadRateState(courseId: string): Promise<RateState | null> {
  const res = await api.GET('/api/minigolf/courses/{id}', { params: { path: { id: courseId } } })
  const c = res.data
  if (!c || c.canRate === undefined) return null
  return { canRate: c.canRate, myRating: c.myRating ?? null }
}

/** Rates the course; the stars now stored, or null if that failed. */
export async function rateCourse(courseId: string, stars: number): Promise<number | null> {
  const res = await api.PUT('/api/minigolf/courses/{id}/rating', { params: { path: { id: courseId } }, body: { stars } })
  return res.data?.myRating ?? null
}

// shortcut: one key per finished game stays in this device's storage; fine at a few bytes each, prune if it grows
const promptKey = (sessionId: string) => `minigolf.ratePrompt.${sessionId}`

/** The win screen asked about this game already (rated or skipped): it doesn't ask again. */
export const promptAnswered = (sessionId: string): boolean => readFlag(promptKey(sessionId))
export const answerPrompt = (sessionId: string): void => writeFlag(promptKey(sessionId), true)

export async function loadRatedCourses(): Promise<RatedCourse[] | null> {
  return (await api.GET('/api/admin/minigolf/ratings')).data?.courses ?? null
}

export async function loadRaters(courseId: string): Promise<Rater[] | null> {
  return (await api.GET('/api/admin/minigolf/courses/{id}/ratings', { params: { path: { id: courseId } } })).data?.ratings ?? null
}

/** A moderator removes one player's rating; false if that failed. */
export async function removeRating(courseId: string, userId: string, reason: string): Promise<boolean> {
  const res = await api.POST('/api/admin/minigolf/courses/{id}/ratings/{userId}/remove', {
    params: { path: { id: courseId, userId } },
    body: { reason: reason.trim() },
  })
  return !res.error
}
