// The Coach page's leg list (Coach-Review): its filters, the legs grouped by game, each game's
// title, when it finished and what the coach found in each leg.
import type { CoachLegCounts, CoachLegRow } from '$lib/api'
import { calendarDaysAgo, plural, weekday } from '$lib/fmt'
import { formatWhen } from '$lib/history'
import { rulesOf } from '$lib/gameViews/rules'
import { doublingLetter } from '$shared/coach'
import type { SkillGrade } from '$shared/coach'
import { SKILL_TONE, type PillView } from './tone'

/** A leg's title: "vs Lena", "vs Max, Sophie", or "Solo" without an opponent. */
export const vsLine = (opponents: readonly string[]): string => (opponents.length ? `vs ${opponents.join(', ')}` : 'Solo')

/** The Coach page's leg filters, as the API names them */
export const COACH_FILTERS = [
  { id: 'all', label: 'All legs' },
  { id: 'lost', label: 'Lost' },
  { id: 'ranked', label: 'Ranked' },
  { id: 'missedDoubles', label: 'Missed doubles' },
  { id: 'badSetups', label: 'Bad setups' },
  { id: 'lowVisits', label: 'Low visits' },
] as const
export type CoachFilter = (typeof COACH_FILTERS)[number]['id']
/** The filters' ids, for readParam (`filter=lost`) */
export const COACH_FILTER_IDS: readonly CoachFilter[] = COACH_FILTERS.map(f => f.id)

/** The leg list's desktop grid: Leg, Result, Darts, Avg, Grades, Coach found, Review */
export const LEG_COLUMNS = 'lg:grid-cols-[64px_70px_60px_64px_172px_minmax(0,1fr)_150px]'

/** A game of the list with its legs, newest first as the API sends them */
export type CoachGame = Pick<
  CoachLegRow,
  'gameId' | 'finishedAt' | 'opponents' | 'config' | 'ranked' | 'lobby' | 'gameWon' | 'legsWon' | 'legsPlayed'
> & { legs: CoachLegRow[] }

/** The legs grouped by game, in the order the games first appear: a game whose legs span two pages
 *  stays one group once both are loaded. */
export function groupByGame(rows: readonly CoachLegRow[]): CoachGame[] {
  const games = new Map<string, CoachGame>()
  for (const row of rows) {
    const game = games.get(row.gameId)
    if (game) game.legs.push(row)
    else {
      const { gameId, finishedAt, opponents, config, ranked, lobby, gameWon, legsWon, legsPlayed } = row
      games.set(gameId, { gameId, finishedAt, opponents, config, ranked, lobby, gameWon, legsWon, legsPlayed, legs: [row] })
    }
  }
  return [...games.values()]
}

/** A game's line under its title: ranked or its lobby, its rules, when it finished.
 *  "Friday darts · 501 · Double out · First to 2 · Today 21:14" */
export function gameLine(game: CoachGame, now: Date): string {
  const rules = rulesOf('x01', game.config, game.opponents.length + 1)
  return [game.ranked ? 'Ranked' : game.lobby, rules, legWhen(game.finishedAt, now)].filter(Boolean).join(' · ')
}

/** "1 of 3 legs won": the legs of the game you threw in, whatever the filter shows */
export const legsLine = (game: Pick<CoachGame, 'legsWon' | 'legsPlayed'>): string =>
  `${game.legsWon} of ${plural(game.legsPlayed, 'leg')} won`

/** A leg's three skill letters, as the leg review names them */
export const legGrades = (row: Pick<CoachLegRow, 'grades'>): { name: string; grade: SkillGrade['grade'] }[] => [
  { name: 'Scoring', grade: row.grades.scoring },
  { name: 'Setup', grade: row.grades.setup },
  { name: 'Doubling', grade: row.grades.doubling },
]

/** The Checkout rate card over your last 50 legs: checkouts out of the darts thrown with a one-dart
 *  finish on (an even 40 or less, or 50; the aim isn't recorded, so the score is what counts), in the
 *  Doubling skill's letter's tone; a dash before any such dart. */
export function checkoutRate(counts: Pick<CoachLegCounts, 'dartsAtDouble' | 'checkouts'>): {
  value: string
  sub: string
  tone: PillView['tone']
} {
  const { dartsAtDouble: darts, checkouts } = counts
  if (darts === 0) return { value: '–', sub: 'no darts with a one-dart finish on yet', tone: 'plain' }
  return {
    value: `${Math.round((checkouts / darts) * 100)}%`,
    sub: `${plural(checkouts, 'checkout')} from ${plural(darts, 'dart')} with a one-dart finish on`,
    tone: SKILL_TONE[doublingLetter(checkouts, darts) ?? 'none'],
  }
}

/** Whether the Coach list asks the server again for reviews it is still building: only while some
 *  are pending and no request (the first load, Show more, the last ask) is still running. */
export const shouldRefresh = (pending: number, busy: boolean): boolean => pending > 0 && !busy

/** Whether a refresh fetches one more page: until it has the `shown` rows the user had open, as far
 *  as the list goes, so asking again doesn't fold what Show more opened back to the first page. */
export const needsAnotherPage = (fetched: number, shown: number, next: string | null): boolean => next !== null && fetched < shown

/** A leg row's "Coach found" pills: missed doubles red (Bad), bad setups and low visits orange (Weak); a clean leg only its lime pill */
export function coachFound(row: Pick<CoachLegRow, 'missedDoubles' | 'badSetups' | 'lowVisits' | 'clean'>): PillView[] {
  if (row.clean) return [{ label: 'Clean leg', tone: 'lime' }]
  const pills: PillView[] = []
  if (row.missedDoubles > 0) pills.push({ label: plural(row.missedDoubles, 'missed double'), tone: 'bad' })
  if (row.badSetups > 0) pills.push({ label: plural(row.badSetups, 'bad setup'), tone: 'weak' })
  if (row.lowVisits > 0) pills.push({ label: plural(row.lowVisits, 'low visit'), tone: 'weak' })
  return pills
}

/** When a leg finished (Coach-Review): "Today 21:14", "Yesterday", the weekday ("Mon") within the
 *  week, the date beyond it. */
export function legWhen(iso: string, now: Date): string {
  const { day, time } = formatWhen(iso, now)
  if (day === 'Today') return `Today ${time}`
  const d = new Date(iso)
  const ago = calendarDaysAgo(d, now)
  return ago >= 2 && ago <= 6 ? weekday(d) : day
}
