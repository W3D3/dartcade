// Daily and weekly mission sets (canvas Missions, Admin-Missions): every day an Easy, Medium and
// Hard mission and one of each per week (Monday to Sunday), scheduled by admins. A slot is live for a
// player from their own midnight (`local`) or from midnight UTC (`utc`); completing its mission then
// clears it. Pure rules, shared by the server and the admin page.
import type { Difficulty } from './missions/types.js'
import { addDays, daysBetween, localDate, periodEnd, periodKey, startOfLocalDay, type Period } from './progression.js'

export const SET_PERIODS = ['daily', 'weekly'] as const satisfies readonly Period[]
export const SET_DIFFICULTIES = ['easy', 'medium', 'hard'] as const satisfies readonly Difficulty[]
export type SetDifficulty = (typeof SET_DIFFICULTIES)[number]
export type LiveAt = 'local' | 'utc'

export type SlotKey = { period: Period; difficulty: SetDifficulty; startsOn: string }

/** A period's XP per clear and the bonus for clearing all three. */
export type SetRewards = Record<SetDifficulty | 'bonus', number>

/** A mission comes back into the schedule only this many days after (or before) another slot of it. */
export const REPEAT_DAYS = 30

/** The furthest ahead of UTC a player's midnight can be (UTC+14). */
const EARLIEST_MS = 14 * 60 * 60 * 1000

export const isSetDifficulty = (d: Difficulty): d is SetDifficulty => SET_DIFFICULTIES.some(x => x === d)

export const slotId = (k: SlotKey): string => `${k.period}:${k.difficulty}:${k.startsOn}`

const zoneOf = (liveAt: LiveAt, timeZone: string | null): string | null => (liveAt === 'utc' ? 'UTC' : timeZone)

/** The start date of the `period` slot live at `at` for a player in `timeZone`, by how slots go live. */
export const slotStartAt = (period: Period, liveAt: LiveAt, at: Date, timeZone: string | null): string =>
  periodKey(period, localDate(at, zoneOf(liveAt, timeZone)))

/** When the slot starting on `startsOn` ends for a player in `timeZone`. */
export const slotEndsAt = (period: Period, liveAt: LiveAt, startsOn: string, timeZone: string | null): Date =>
  startOfLocalDay(periodEnd(period, startsOn), zoneOf(liveAt, timeZone))

/** Whether the slot has gone live for someone somewhere: from then on it isn't changed. */
export const slotStarted = (startsOn: string, now: Date): boolean => now.getTime() >= Date.parse(`${startsOn}T00:00:00Z`) - EARLIEST_MS

/** Whether `startsOn` can start a `period` slot: any day, or a Monday for a week. */
export const validStart = (period: Period, startsOn: string): boolean => periodKey(period, startsOn) === startsOn

/** Whether a slot on `startsOn` is closer than REPEAT_DAYS to another slot of the same mission (`dates`). */
export const tooRecent = (startsOn: string, dates: readonly string[]): boolean =>
  dates.some(d => Math.abs(daysBetween(d, startsOn)) < REPEAT_DAYS)

/** Every slot of the days `from` to `to` (inclusive): three a day, three a week for each Monday. */
export function slotKeys(from: string, to: string): SlotKey[] {
  const keys: SlotKey[] = []
  for (let day = from; day <= to; day = addDays(day, 1))
    for (const period of SET_PERIODS)
      if (validStart(period, day)) for (const difficulty of SET_DIFFICULTIES) keys.push({ period, difficulty, startsOn: day })
  return keys
}

/** Days in a row, ending today or yesterday, with a daily clear (`days`: the cleared slots' dates). */
export function clearStreak(days: readonly string[], today: string): number {
  const cleared = new Set(days)
  let day = cleared.has(today) ? today : addDays(today, -1)
  let streak = 0
  while (cleared.has(day)) {
    streak++
    day = addDays(day, -1)
  }
  return streak
}

/** A mission auto-fill may pick: its difficulty, its plays and the dates of its other slots. */
export type PoolEntry = { id: string; difficulty: Difficulty; plays: number; dates: readonly string[] }

/**
 * A mission for each empty slot, in date order: of the slot's difficulty, not too recent, the most
 * played first. A slot nothing fits stays empty. Picks count for the later slots' repeat rule.
 */
export function autoFill(empty: readonly SlotKey[], pool: readonly PoolEntry[]): { key: SlotKey; missionId: string }[] {
  const dates = new Map(pool.map(p => [p.id, [...p.dates]]))
  const ranked = [...pool].sort((a, b) => b.plays - a.plays || a.id.localeCompare(b.id))
  const picks: { key: SlotKey; missionId: string }[] = []
  for (const key of [...empty].sort((a, b) => a.startsOn.localeCompare(b.startsOn))) {
    const pick = ranked.find(p => p.difficulty === key.difficulty && !tooRecent(key.startsOn, dates.get(p.id) ?? []))
    if (!pick) continue
    dates.get(pick.id)?.push(key.startsOn)
    picks.push({ key, missionId: pick.id })
  }
  return picks
}
