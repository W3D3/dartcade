// The admin page for the daily and weekly mission sets (`#/admin/missions`, Admin-Missions artboard):
// its calls, the calendar's days and cells, Needs attention and the pool's marks. The rules are the
// server's (shared/missionSets.ts), used here to show them before a write is refused.
import { api } from '$lib/api'
import type { components } from '$lib/api/schema'
import { addDays, daysBetween, periodKey } from '$shared/progression'
import { SET_DIFFICULTIES, slotId, slotKeys, tooRecent, type SetDifficulty, type SlotKey } from '$shared/missionSets'
import { plural } from '$shared/plural'
import { DIFFICULTY_LABEL, fmtClock } from '$lib/missions/view'

export type AdminMissionSets = components['schemas']['AdminMissionSets']
export type AdminSlot = components['schemas']['AdminMissionSlot']
export type PoolEntry = components['schemas']['MissionPoolEntry']
export type AuditEntry = components['schemas']['MissionSetAuditEntry']
export type RewardDefaults = components['schemas']['MissionSetRewardDefaults']
export type SlotChange = components['schemas']['MissionSlotChange']
export type { SetDifficulty, SlotKey }
export { SET_DIFFICULTIES, slotId }

type Result<T = true> = { ok: T } | { error: string }

export const ADMIN_MISSION_TABS = ['schedule', 'pool', 'results', 'audit'] as const
export type AdminMissionTab = (typeof ADMIN_MISSION_TABS)[number]
export const tabOf = (s: string | undefined): AdminMissionTab => ADMIN_MISSION_TABS.find(t => t === s) ?? 'schedule'

export type View = 'week' | 'month'

/** What a drag onto the calendar carries: a pool mission's id, or a slot's id (a swap). */
export const DRAG_MISSION = 'application/x-dartcade-mission'
export const DRAG_SLOT = 'application/x-dartcade-slot'

/** Why the server refused a schedule change, in words. */
const PROBLEMS: Record<string, string> = {
  'not a start': 'A weekly mission starts on a Monday.',
  started: 'That slot is live already, so it can’t change.',
  'not in pool': 'Only missions everyone can play (saved, not hidden) can be scheduled.',
  difficulty: 'The mission’s difficulty isn’t the slot’s.',
  'too recent': 'That mission is scheduled within 30 days already.',
}
const problem = (error: unknown, fallback: string) =>
  PROBLEMS[typeof error === 'object' && error && 'error' in error ? String(error.error) : ''] ?? fallback

// ---- Calls ------------------------------------------------------------------------------------

export async function loadSchedule(from: string, to: string): Promise<AdminMissionSets | null> {
  return (await api.GET('/api/admin/mission-sets', { params: { query: { from, to } } })).data ?? null
}

export async function loadPool(): Promise<PoolEntry[] | null> {
  return (await api.GET('/api/admin/mission-sets/pool')).data?.missions ?? null
}

export async function loadAudit(): Promise<AuditEntry[] | null> {
  return (await api.GET('/api/admin/mission-sets/audit')).data?.entries ?? null
}

export async function setSlot(k: SlotKey, change: SlotChange): Promise<Result> {
  const res = await api.PUT('/api/admin/mission-sets/slots/{period}/{difficulty}/{startsOn}', { params: { path: k }, body: change })
  return res.error ? { error: problem(res.error, 'Couldn’t schedule the mission.') } : { ok: true }
}

export async function removeSlot(k: SlotKey): Promise<Result> {
  const res = await api.DELETE('/api/admin/mission-sets/slots/{period}/{difficulty}/{startsOn}', { params: { path: k } })
  return res.error ? { error: problem(res.error, 'Couldn’t empty the slot.') } : { ok: true }
}

export async function swapSlots(a: SlotKey, b: SlotKey): Promise<Result> {
  const res = await api.POST('/api/admin/mission-sets/swap', { body: { a, b } })
  return res.error ? { error: problem(res.error, 'Couldn’t swap the missions.') } : { ok: true }
}

export async function autoFill(from: string, to: string): Promise<Result<number>> {
  const res = await api.POST('/api/admin/mission-sets/auto-fill', { body: { from, to } })
  return res.data ? { ok: res.data.filled.length } : { error: 'Couldn’t fill the empty slots.' }
}

export async function saveRewards(rewards: RewardDefaults): Promise<Result> {
  const res = await api.PUT('/api/admin/mission-sets/rewards', { body: rewards })
  return res.error ? { error: 'Couldn’t save the rewards.' } : { ok: true }
}

// ---- The calendar -----------------------------------------------------------------------------

/** The days the view shows around `anchor`: its week (Monday first), or its month padded to whole weeks. */
export function viewDays(view: View, anchor: string): string[] {
  if (view === 'week') return Array.from({ length: 7 }, (_, i) => addDays(periodKey('weekly', anchor), i))
  const first = `${anchor.slice(0, 7)}-01`
  const last = addDays(`${addDays(first, 32).slice(0, 7)}-01`, -1)
  const from = periodKey('weekly', first)
  const to = addDays(periodKey('weekly', last), 6)
  return Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i))
}

/** The anchor one view back or on. */
export const stepAnchor = (view: View, anchor: string, by: -1 | 1): string =>
  view === 'week' ? addDays(anchor, 7 * by) : `${addDays(`${anchor.slice(0, 7)}-15`, 30 * by).slice(0, 7)}-01`

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const YEAR = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' })
const utc = (d: string) => new Date(`${d}T12:00:00Z`)

export const dayNumber = (d: string): string => String(Number(d.slice(8)))
export const weekdayOf = (d: string): string => WEEKDAY.format(utc(d))
/** "Fri 21 Nov". */
export const shortDate = (d: string): string => `${weekdayOf(d)} ${DATE.format(utc(d))}`
export const longDate = (d: string): string => YEAR.format(utc(d))

/** "17 – 23 Nov 2026", "November 2026". */
export function rangeLabel(view: View, anchor: string): string {
  if (view === 'month') return MONTH.format(utc(anchor))
  const days = viewDays('week', anchor)
  const [from, to] = [days[0] ?? anchor, days[6] ?? anchor]
  return from.slice(0, 7) === to.slice(0, 7)
    ? `${dayNumber(from)} – ${YEAR.format(utc(to))}`
    : `${DATE.format(utc(from))} – ${YEAR.format(utc(to))}`
}

/** "Season" until seasons exist: the calendar quarter, as Tournaments shows it. */
export function seasonLabel(today: string): string {
  const q = Math.floor((Number(today.slice(5, 7)) - 1) / 3)
  return `${['Winter', 'Spring', 'Summer', 'Autumn'][q]} ${today.slice(0, 4)} · Q${q + 1}`
}

/** `missed`: gone live (or past) with no mission, so it can't take one any more. */
export type CellState = 'past' | 'live' | 'scheduled' | 'empty' | 'missed'

export const PERIOD_LABEL = { daily: 'Daily', weekly: 'Weekly' } as const

/** "Daily Hard · Fri 20 Nov", "Weekly Easy · week of Mon 16 Nov". */
export const slotTitle = (k: SlotKey): string =>
  `${PERIOD_LABEL[k.period]} ${DIFFICULTY_LABEL[k.difficulty]} · ${k.period === 'weekly' ? 'week of ' : ''}${shortDate(k.startsOn)}`

/** A slot's id read back ("daily:easy:2026-11-18"), or null when it isn't one. */
export function keyOf(id: string): SlotKey | null {
  const [period, d, startsOn] = id.split(':')
  const difficulty = SET_DIFFICULTIES.find(x => x === d)
  if ((period !== 'daily' && period !== 'weekly') || !difficulty || !startsOn) return null
  return { period, difficulty, startsOn }
}

/** The XP field's problem, or null: a whole number from 0 to 10,000, as the server takes it. */
export const xpProblem = (n: number): string | null =>
  Number.isInteger(n) && n >= 0 && n <= 10_000 ? null : 'Enter a whole number from 0 to 10,000.'

/** What players see right now: today's daily slots and this week's weekly ones, Easy to Hard. */
export function liveNow(slots: ReadonlyMap<string, AdminSlot>, today: string): { key: SlotKey; slot: AdminSlot | undefined }[] {
  const monday = periodKey('weekly', today)
  return (['daily', 'weekly'] as const).flatMap(period =>
    SET_DIFFICULTIES.map(difficulty => {
      const key = { period, difficulty, startsOn: period === 'daily' ? today : monday }
      return { key, slot: slots.get(slotId(key)) }
    }),
  )
}

/** The slots `k` can swap with: the same period and difficulty, in `days`, not gone live. */
export function swapTargets(k: SlotKey, days: readonly string[], slots: ReadonlyMap<string, AdminSlot>, today: string): SlotKey[] {
  const starts = k.period === 'daily' ? days : [...new Set(days.map(d => periodKey('weekly', d)))]
  return starts
    .map(startsOn => ({ period: k.period, difficulty: k.difficulty, startsOn }))
    .filter(o => o.startsOn !== k.startsOn && changeable(cellState(o, slots.get(slotId(o)), today)))
}

/** A slot's state on the calendar: past, live, scheduled, empty (open for a mission) or missed. */
export function cellState(k: SlotKey, slot: AdminSlot | undefined, today: string): CellState {
  const end = addDays(k.startsOn, k.period === 'daily' ? 1 : 7)
  // The server sends only slots with a row; one without went live when its day began
  const started = slot?.started ?? k.startsOn <= today
  if (!slot?.mission) return started || end <= today ? 'missed' : 'empty'
  if (end <= today) return 'past'
  return started ? 'live' : 'scheduled'
}

/** A slot's state in words (the dialog, the agenda). */
export const CELL_LABEL: Record<CellState, string> = {
  past: 'Past',
  live: 'Live now',
  scheduled: 'Scheduled',
  empty: 'Empty',
  missed: 'No mission',
}

/** Only a slot that hasn't gone live takes a change. */
export const changeable = (state: CellState): boolean => state === 'scheduled' || state === 'empty'

/** "74% cleared", or null before anyone played it. */
export const clearedLine = (s: Pick<AdminSlot, 'players' | 'clears'>): string | null =>
  s.players > 0 ? `${Math.round((s.clears / s.players) * 100)}% cleared` : null

/** The slots that go live in the next week with no mission, and next week's weekly ones. */
export function needsAttention(slots: readonly AdminSlot[], today: string): { key: SlotKey; line: string; detail: string }[] {
  const filled = new Set(slots.filter(s => s.mission).map(slotId))
  const nextMonday = addDays(periodKey('weekly', today), 7)
  const out: { key: SlotKey; line: string; detail: string }[] = []
  for (const k of slotKeys(addDays(today, 1), addDays(today, 7)))
    if (k.period === 'daily' && !filled.has(slotId(k)))
      out.push({
        key: k,
        line: `${shortDate(k.startsOn).replace(/ \w+$/, '')} · Daily ${DIFFICULTY_LABEL[k.difficulty]} is empty`,
        detail: `Goes live in ${plural(daysBetween(today, k.startsOn), 'day')}. Players see no ${DIFFICULTY_LABEL[k.difficulty]} mission that day.`,
      })
  const weekly = SET_DIFFICULTIES.filter(d => !filled.has(slotId({ period: 'weekly', difficulty: d, startsOn: nextMonday })))
  if (weekly.length > 0)
    out.push({
      key: { period: 'weekly', difficulty: weekly[0] ?? 'easy', startsOn: nextMonday },
      line: 'Next week · weekly slots',
      detail: `${3 - weekly.length} of 3 assigned. Weekly missions go live Mon ${DATE.format(utc(nextMonday))}.`,
    })
  return out
}

// ---- The pool ---------------------------------------------------------------------------------

/** A pool mission's line: "used 17 Nov · too recent" for the slot picked, "used 12 Oct", "never used". */
export function usedLine(entry: PoolEntry, slot: SlotKey | null): { text: string; tooRecent: boolean } {
  const last = entry.dates.at(-1)
  const recent =
    slot !== null &&
    tooRecent(
      slot.startsOn,
      entry.dates.filter(d => d !== slot.startsOn),
    )
  if (!last) return { text: 'never used', tooRecent: false }
  return { text: `used ${DATE.format(utc(last))}${recent ? ' · too recent' : ''}`, tooRecent: recent }
}

/** The last slot before `startsOn` that used the mission, as a date, or "never". */
export function lastUsed(entry: PoolEntry | undefined, startsOn: string): string {
  const before = entry?.dates.filter(d => d < startsOn).at(-1)
  return before ? DATE.format(utc(before)) : 'never'
}

export const percent = (rate: number | null): string => (rate === null ? '—' : `${Math.round(rate * 100)}%`)

// ---- The audit log ----------------------------------------------------------------------------

const AUDIT_WORDS: Record<string, string> = {
  'missions.slot.set': 'Scheduled',
  'missions.slot.swap': 'Swapped',
  'missions.slot.remove': 'Emptied',
  'missions.slot.autofill': 'Auto-filled',
  'missions.rewards': 'Changed the default rewards',
}

/** An audit row in words: what was done, to which slot, with which mission (named from the pool). */
export function auditLine(e: AuditEntry, pool: readonly PoolEntry[]): { action: string; target: string; mission: string } {
  const k = keyOf(e.target)
  const id = typeof e.detail === 'object' && e.detail && 'missionId' in e.detail ? e.detail.missionId : null
  const mission = typeof id === 'string' ? (pool.find(p => p.card.id === id)?.card.mission.name ?? 'A mission no longer in the pool') : ''
  return { action: AUDIT_WORDS[e.action] ?? e.action, target: k ? slotTitle(k) : '', mission }
}

const STAMP = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
/** "18 Nov 2026, 17:40", in the viewer's time. */
export const stamp = (iso: string): string => STAMP.format(new Date(iso))

/** An average clear time, or a dash while nobody has cleared it. */
export const avgLine = (ms: number | null) => (ms === null ? '—' : fmtClock(ms))
