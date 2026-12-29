// Seasons' rules for the admin page and its API (docs/superpowers/specs/2026-12-29-seasons-design.md):
// a season's status, and what a new or edited one may be. Pure, shared with the SPA's form.
// The current season at an instant is the latest to have started; seasons never overlap.
import { isTrack } from './progression.js'

export type SeasonTimes = { id: number; startsAt: Date }
export type SeasonStatus = 'past' | 'current' | 'scheduled'

/** The season running at `now`, as db/progression.ts seasonAt picks it: the latest started, before the first start the first. */
export function currentOf<S extends SeasonTimes>(seasons: readonly S[], now: Date): S | undefined {
  const started = seasons.filter(s => s.startsAt <= now)
  const pool = started.length > 0 ? started : seasons
  const later = started.length > 0
  return pool.reduce<S | undefined>((a, b) => (a === undefined || b.startsAt > a.startsAt === later ? b : a), undefined)
}

export function seasonStatus(s: SeasonTimes, seasons: readonly SeasonTimes[], now: Date): SeasonStatus {
  if (currentOf(seasons, now)?.id === s.id) return 'current'
  return s.startsAt > now ? 'scheduled' : 'past'
}

export type SeasonDraft = { name: string; track: string; startsAt: Date; endsAt: Date }

export const SEASON_NAME_MAX = 40

/**
 * Why `draft` can't be saved, or null. `editing`: the season it replaces (null for a new one).
 * A new or scheduled season starts in the future, after every earlier season's start and before every
 * later one's (seasons run in number order), so it never
 * reaches back into a season players already played; a started one keeps its start and track.
 */
export function seasonProblem(
  draft: SeasonDraft,
  editing: (SeasonTimes & { track: string }) | null,
  seasons: readonly SeasonTimes[],
  now: Date,
): string | null {
  const name = draft.name.trim()
  if (name.length === 0) return 'Give the season a name.'
  if (name.length > SEASON_NAME_MAX) return `A name is at most ${SEASON_NAME_MAX} characters.`
  if (!isTrack(draft.track)) return 'Pick a rewards track.'
  if (draft.endsAt <= draft.startsAt) return 'The end has to be after the start.'
  const started = editing !== null && editing.startsAt <= now
  if (started) {
    if (draft.startsAt.getTime() !== editing.startsAt.getTime()) return 'A season that started keeps its start.'
    if (draft.track !== editing.track) return 'A season that started keeps its rewards track.'
    return null
  }
  if (draft.startsAt <= now) return 'A new season starts in the future. Use Start now to start it at once.'
  // Seasons run in number order: after every earlier one, before every later one (a new one is the last)
  const before = seasons.filter(s => editing === null || s.id < editing.id)
  const after = editing === null ? [] : seasons.filter(s => s.id > editing.id)
  if (before.some(s => s.startsAt >= draft.startsAt)) return 'It has to start after every earlier season.'
  if (after.some(s => s.startsAt <= draft.startsAt)) return 'It has to start before every later season.'
  return null
}
