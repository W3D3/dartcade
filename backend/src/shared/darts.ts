/** Darts in one visit. */
export const DARTS_PER_VISIT = 3

/** The most a visit can score: three treble 20s. */
export const MAX_VISIT = 180

/** Points per three darts, or null before any dart. */
export const perVisitAverage = (points: number, darts: number): number | null => (darts > 0 ? (points / darts) * DARTS_PER_VISIT : null)

export type VisitTier = 'max' | '140' | 'ton'

/** Bands a visit's score: 180, 140 to 179, 100 to 139. Anything lower (or a bust, scored as 0) is null. */
export function visitTier(score: number): VisitTier | null {
  if (score >= MAX_VISIT) return 'max'
  if (score >= 140) return '140'
  if (score >= 100) return 'ton'
  return null
}

/** What scoring needs of a dart; the backend's detected dart and the SPA's both fit. */
export type ScoredDart = { segment: { number: number; multiplier: number }; score: number }

/** A dart's points under the bull's scoring: under 50/50 the outer bull counts 50 too. */
export function effectiveDartScore(dart: ScoredDart, bullValue: '25_50' | '50_50'): number {
  const { number, multiplier } = dart.segment
  if (multiplier === 0) return 0
  if (number === 25 && bullValue === '50_50') return 50
  return dart.score
}

// The bull counts as a double however it is reported (Board Manager and manual
// entry send number 50 with multiplier 1; its score is 50 either way).
export const isDouble = (dart: ScoredDart) => dart.segment.multiplier === 2 || dart.segment.number === 50
