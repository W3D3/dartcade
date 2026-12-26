// Minigolf course ratings (flag minigolf.ratings.enabled): what other players see of them, shared
// by the API and the SPA.

/** Below this many ratings that count, other players see no average (one vote would swing it). */
export const RATING_MIN_COUNT = 3

/** The average and how many ratings it is of. */
export type RatingSummary = { average: number; count: number }
/** What the author and admins see: also how many gave 1 to 5 stars (index 0 is 1 star). */
export type RatingStats = RatingSummary & { distribution: number[] }

/** What other players see of a course's ratings: nothing below RATING_MIN_COUNT. */
export const publicRating = (s: RatingStats | undefined): RatingSummary | null =>
  s && s.count >= RATING_MIN_COUNT ? { average: s.average, count: s.count } : null
