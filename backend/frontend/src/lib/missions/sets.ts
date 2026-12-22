// The daily and weekly mission sets on top of the Missions page (Missions, Tablet-Missions,
// Missions-Phone artboards): their words, pills and countdowns. The rules are the server's
// (shared/missionSets.ts); this only shows them.
import { api } from '$lib/api'
import type { components } from '$lib/api/schema'
import { stepTitle } from '$shared/missions/describe'
import { plural } from '$shared/plural'
import { fmtClock, type Pill } from './view'

export type MissionSets = components['schemas']['MissionSets']
export type MissionSet = components['schemas']['MissionSet']
export type MissionSetSlot = components['schemas']['MissionSetSlot']
type Mission = MissionSetSlot['mission']['mission']

export const PERIOD_LABEL: Record<MissionSet['period'], string> = { daily: 'Daily', weekly: 'Weekly' }

/** The sets; null if the request failed or the sets are off for the user (404). */
export async function loadSets(): Promise<MissionSets | null> {
  return (await api.GET('/api/missions/sets')).data ?? null
}

/** The steps in a line: "D20 → D16 → D8", "170 checkout → T20 ×3 → Bull finish". */
export const stepsLine = (m: Mission): string => m.steps.map(stepTitle).join(' → ')

/** The darts one try may take, when the mission has one step with a dart window (missions have no overall dart limit). */
function dartLimit(m: Mission): number | null {
  if (m.steps.length !== 1) return null
  const step = m.steps[0]
  if (step.type === 'checkout') return step.maxDarts
  if ('within' in step && typeof step.within === 'number') return step.within
  return null
}

/** The order a mission asks for: its steps', or with one step its targets' (null: nothing to order). */
function orderOf(m: Mission): 'any' | 'in_order' | null {
  if (m.steps.length > 1) return m.order
  const step = m.steps[0]
  return step.type === 'hit' && step.targets.length > 1 ? step.order : null
}

/** A set row's limits: the order, the darts, the time limit. */
export function limitPills(m: Mission): Pill[] {
  const pills: Pill[] = []
  const order = orderOf(m)
  if (order) pills.push({ label: order === 'any' ? 'Any order' : 'In order', tone: 'ice' })
  const darts = dartLimit(m)
  if (darts !== null) pills.push({ label: plural(darts, 'dart'), tone: 'neutral' })
  if (m.timeLimit !== undefined) pills.push({ label: `${Math.round(m.timeLimit / 60)} min`, tone: 'clock' })
  return pills
}

/** "Your result: 14 darts · 1:12". */
export const resultLine = (c: NonNullable<MissionSetSlot['clear']>): string =>
  `Your result: ${plural(c.darts, 'dart')} · ${fmtClock(c.timeMs)}`

/** The periods that have ended by `now`, as one key ('' while none has): the page reloads once per key. */
export const endedKey = (sets: Record<MissionSet['period'], { endsAt: string }>, now: number): string =>
  [sets.daily, sets.weekly]
    .filter(s => Date.parse(s.endsAt) <= now)
    .map(s => s.endsAt)
    .join()

export const clearedCount = (set: MissionSet): number => set.slots.filter(s => s.clear !== null).length

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * The time left of a period, by `now`: a day as "09:42:10", a week as "4d 9h" (under a day "9h 12m").
 * `long` adds the words the wider screens show: "resets in 09:42:10", "resets Mon 00:00 · 4d 9h".
 */
export function countdown(set: Pick<MissionSet, 'period' | 'endsAt'>, now: number, long: boolean): string {
  const left = Math.max(0, Date.parse(set.endsAt) - now)
  const s = Math.floor(left / 1000)
  const [d, h, m] = [Math.floor(s / 86_400), Math.floor((s % 86_400) / 3600), Math.floor((s % 3600) / 60)]
  if (set.period === 'daily') {
    const clock = `${pad(Math.floor(s / 3600))}:${pad(m)}:${pad(s % 60)}`
    return long ? `resets in ${clock}` : clock
  }
  const short = d > 0 ? `${d}d ${h}h` : `${h}h ${m}m`
  return long ? `resets Mon 00:00 · ${short}` : short
}
