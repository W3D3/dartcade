// Daily and weekly mission sets (migration 100): the schedule, each player's plays and clears of it,
// the reward defaults, and what the admin page shows. The rules are shared/missionSets.ts; the writes
// that change the schedule record an admin_audit row (`missions.slot.*`, `missions.rewards`).
import { sql, type Kysely } from 'kysely'
import type { Database } from './schema.js'
import type { MissionRow } from './missions.js'
import { SET_PERIODS, slotId, slotStartAt, type LiveAt, type SetDifficulty, type SetRewards, type SlotKey } from '../shared/missionSets.js'
import type { Difficulty } from '../shared/missions/types.js'
import type { Period } from '../shared/progression.js'

export type SlotRow = SlotKey & { missionId: string | null; xp: number | null; liveAt: LiveAt }
export type SlotChange = { missionId: string; xp: number | null; liveAt: LiveAt }

const slots = (db: Kysely<Database>) =>
  db
    .selectFrom('mission_slots')
    .select(['period', 'difficulty', sql<string>`starts_on::text`.as('startsOn'), 'mission_id', 'xp', 'live_at'])

type Selected = {
  period: Period
  difficulty: SetDifficulty
  startsOn: string
  mission_id: string | null
  xp: number | null
  live_at: LiveAt
}
const toSlot = (r: Selected): SlotRow => ({
  period: r.period,
  difficulty: r.difficulty,
  startsOn: r.startsOn,
  missionId: r.mission_id,
  xp: r.xp,
  liveAt: r.live_at,
})

/** The row of slot `k`, in mission_slots or mission_slot_plays. */
const keyIs = (k: SlotKey) => sql<boolean>`(period, difficulty, starts_on) = (${k.period}, ${k.difficulty}, ${k.startsOn}::date)`

/** The slots starting from `from` to `to` (YYYY-MM-DD, inclusive), filled or not. */
export async function slotsBetween(db: Kysely<Database>, from: string, to: string): Promise<SlotRow[]> {
  return (await slots(db).where('starts_on', '>=', from).where('starts_on', '<=', to).orderBy('starts_on').execute()).map(toSlot)
}

export async function getSlot(db: Kysely<Database>, k: SlotKey): Promise<SlotRow | null> {
  const r = await slots(db).where(keyIs(k)).executeTakeFirst()
  return r ? toSlot(r) : null
}

/** The slots live at `at` for a player in `timeZone`: per period and difficulty the latest that started for them. */
export async function liveSlots(db: Kysely<Database>, at: Date, timeZone: string | null): Promise<SlotRow[]> {
  const starts = (liveAt: LiveAt) => SET_PERIODS.map(p => slotStartAt(p, liveAt, at, timeZone))
  const found = (
    await slots(db)
      .where(eb =>
        eb.or([
          eb.and([eb('live_at', '=', 'local'), eb('starts_on', 'in', starts('local'))]),
          eb.and([eb('live_at', '=', 'utc'), eb('starts_on', 'in', starts('utc'))]),
        ]),
      )
      .orderBy('starts_on', 'desc')
      .execute()
  )
    .map(toSlot)
    // A daily key may match a weekly slot's Monday: keep each slot only under its own period's start
    .filter(s => s.startsOn === slotStartAt(s.period, s.liveAt, at, timeZone))
  const seen = new Set<string>()
  return found.filter(s => {
    const k = `${s.period}:${s.difficulty}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

/** Every slot date of each mission (for the repeat rule), but the slots in `except`. */
export async function slotDates(db: Kysely<Database>, missionIds: string[], except: SlotKey[] = []): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>(missionIds.map(id => [id, []]))
  if (missionIds.length === 0) return out
  const skip = new Set(except.map(slotId))
  for (const r of await slots(db).where('mission_id', 'in', missionIds).execute())
    if (r.mission_id && !skip.has(slotId(r))) out.get(r.mission_id)?.push(r.startsOn)
  return out
}

// ---- Admin writes ----------------------------------------------------------------------------

/** Serializes schedule writes, so two admins can't both pass the repeat rule with the same mission. */
export const lockSchedule = (trx: Kysely<Database>) => sql`SELECT pg_advisory_xact_lock(hashtext('dartcade.missionSlots'))`.execute(trx)

const audit = (trx: Kysely<Database>, adminId: string, action: string, target: string, detail: unknown) =>
  trx
    .insertInto('admin_audit')
    .values({ admin_user_id: adminId, action, target, detail: JSON.stringify(detail) })
    .execute()

export async function setSlot(
  trx: Kysely<Database>,
  adminId: string,
  k: SlotKey,
  c: SlotChange,
  action = 'missions.slot.set',
): Promise<void> {
  const values = { mission_id: c.missionId, xp: c.xp, live_at: c.liveAt, updated_by: adminId, updated_at: new Date() }
  await trx
    .insertInto('mission_slots')
    .values({ period: k.period, difficulty: k.difficulty, starts_on: k.startsOn, ...values })
    .onConflict(oc => oc.columns(['period', 'difficulty', 'starts_on']).doUpdateSet(values))
    .execute()
  await audit(trx, adminId, action, slotId(k), c)
}

export async function removeSlot(trx: Kysely<Database>, adminId: string, k: SlotKey): Promise<void> {
  await trx.deleteFrom('mission_slots').where(keyIs(k)).execute()
  await audit(trx, adminId, 'missions.slot.remove', slotId(k), {})
}

export async function getRewards(db: Kysely<Database>): Promise<Record<Period, SetRewards>> {
  const rows = await db.selectFrom('mission_set_rewards').selectAll().execute()
  const of = (p: Period) => {
    const r = rows.find(x => x.period === p)
    if (!r) throw new Error(`mission_set_rewards has no ${p} row`)
    return { easy: r.easy, medium: r.medium, hard: r.hard, bonus: r.bonus }
  }
  return { daily: of('daily'), weekly: of('weekly') }
}

export async function setRewards(db: Kysely<Database>, adminId: string, rewards: Record<Period, SetRewards>): Promise<void> {
  await db.transaction().execute(async trx => {
    for (const period of SET_PERIODS)
      await trx.updateTable('mission_set_rewards').set(rewards[period]).where('period', '=', period).execute()
    await audit(trx, adminId, 'missions.rewards', 'rewards', rewards)
  })
}

// ---- Plays and clears ------------------------------------------------------------------------

export type Clear = { at: Date; timeMs: number; darts: number; xp: number }

/** Notes that the player played the slot's mission while it was theirs (once per slot). */
export async function recordPlay(trx: Kysely<Database>, k: SlotKey, userId: string, at: Date): Promise<void> {
  await trx
    .insertInto('mission_slot_plays')
    .values({ period: k.period, difficulty: k.difficulty, starts_on: k.startsOn, user_id: userId, played_at: at })
    .onConflict(oc => oc.columns(['period', 'difficulty', 'starts_on', 'user_id']).doNothing())
    .execute()
}

/** Records the player's clear of the slot; false when it was cleared already. */
export async function recordClear(trx: Kysely<Database>, k: SlotKey, userId: string, sessionId: string, c: Clear): Promise<boolean> {
  const row = await trx
    .updateTable('mission_slot_plays')
    .set({ cleared_at: c.at, session_id: sessionId, time_ms: c.timeMs, darts: c.darts, xp: c.xp })
    .where(keyIs(k))
    .where('user_id', '=', userId)
    .where('cleared_at', 'is', null)
    .returning('user_id')
    .executeTakeFirst()
  return row !== undefined
}

/** Whether the player was paid the bonus of the set `setKey` (its slots' ids, sorted) already. */
export async function bonusPaid(db: Kysely<Database>, userId: string, setKey: string): Promise<boolean> {
  const row = await db
    .selectFrom('xp_ledger')
    .select('id')
    .where('user_id', '=', userId)
    .where('kind', '=', 'missionSetBonus')
    .where(sql<boolean>`meta ->> 'set' = ${setKey}`)
    .executeTakeFirst()
  return row !== undefined
}

/** The player's clears of `keys`, by slotId. */
export async function clearsOf(db: Kysely<Database>, userId: string, keys: SlotKey[]): Promise<Map<string, Clear>> {
  const out = new Map<string, Clear>()
  if (keys.length === 0) return out
  const rows = await db
    .selectFrom('mission_slot_plays')
    .select(['period', 'difficulty', sql<string>`starts_on::text`.as('startsOn'), 'cleared_at', 'time_ms', 'darts', 'xp'])
    .where('user_id', '=', userId)
    .where('cleared_at', 'is not', null)
    .where(eb => eb.or(keys.map(keyIs)))
    .execute()
  for (const r of rows)
    if (r.cleared_at) out.set(slotId(r), { at: r.cleared_at, timeMs: r.time_ms ?? 0, darts: r.darts ?? 0, xp: r.xp ?? 0 })
  return out
}

/** The dates of the player's cleared daily slots, newest first (a streak's worth: a year at most). */
export async function dailyClearDates(db: Kysely<Database>, userId: string): Promise<string[]> {
  const rows = await db
    .selectFrom('mission_slot_plays')
    .select(sql<string>`starts_on::text`.as('day'))
    .distinct()
    .where('user_id', '=', userId)
    .where('period', '=', 'daily')
    .where('cleared_at', 'is not', null)
    .orderBy('day', 'desc')
    .limit(366)
    .execute()
  return rows.map(r => r.day)
}

/** An invalidated or deleted game's clears no longer count (revokeGameXp takes back their XP). */
export async function unclearSession(trx: Kysely<Database>, sessionId: string): Promise<void> {
  await trx
    .updateTable('mission_slot_plays')
    .set({ cleared_at: null, time_ms: null, darts: null, xp: null })
    .where('session_id', '=', sessionId)
    .execute()
}

// ---- Admin reads -----------------------------------------------------------------------------

export type SlotResult = { players: number; clears: number; avgTimeMs: number | null }

/** Per slot from `from` to `to`: who played it, who cleared it and the clears' average time. */
export async function slotResults(db: Kysely<Database>, from: string, to: string): Promise<Map<string, SlotResult>> {
  const rows = await db
    .selectFrom('mission_slot_plays')
    .select([
      'period',
      'difficulty',
      sql<string>`starts_on::text`.as('startsOn'),
      sql<number>`count(*)::int`.as('players'),
      sql<number>`count(cleared_at)::int`.as('clears'),
      sql<number | null>`avg(time_ms)::int`.as('avgTimeMs'),
    ])
    .where('starts_on', '>=', from)
    .where('starts_on', '<=', to)
    .groupBy(['period', 'difficulty', 'starts_on'])
    .execute()
  return new Map(rows.map(r => [slotId(r), { players: r.players, clears: r.clears, avgTimeMs: r.avgTimeMs }]))
}

/** Whether the schedule may use the mission: everyone's (official or a player's public one), saved and not hidden. */
export const inPool = (m: Pick<MissionRow, 'visibility' | 'status' | 'hiddenAt'>): boolean =>
  m.visibility === 'public' && m.status === 'saved' && m.hiddenAt === null

/** The missions inPool, its SQL twin. */
export async function pool(db: Kysely<Database>): Promise<{ id: string; difficulty: Difficulty }[]> {
  return db
    .selectFrom('missions')
    .select(['id', sql<Difficulty>`definition ->> 'difficulty'`.as('difficulty')])
    .where('visibility', '=', 'public')
    .where('status', '=', 'saved')
    .where('hidden_at', 'is', null)
    .execute()
}

export type MissionStats = { games: number; clearRate: number | null; avgTimeMs: number | null }

/** How each mission went in every finished game of it (test runs left out): its seats' clear rate and average clear time. */
export async function missionStats(db: Kysely<Database>, ids: string[]): Promise<Map<string, MissionStats>> {
  if (ids.length === 0) return new Map()
  const rows = await db
    .selectFrom('game_sessions as g')
    .innerJoin('game_players as p', 'p.session_id', 'g.id')
    .select([
      sql<string>`g.config ->> 'missionId'`.as('missionId'),
      sql<number>`count(*)::int`.as('seats'),
      sql<number>`count(*) FILTER (WHERE (p.stats ->> 'completed')::int = 1)::int`.as('clears'),
      sql<number | null>`(avg((p.stats ->> 'timeMs')::int) FILTER (WHERE (p.stats ->> 'completed')::int = 1))::int`.as('avgTimeMs'),
    ])
    .where('g.game_id', '=', 'mission')
    .where('g.status', '=', 'finished')
    .where(sql<boolean>`g.config ->> 'test' = 'false'`)
    .where(sql<boolean>`g.config ->> 'missionId' = ANY(${ids}::text[])`)
    .groupBy(sql`g.config ->> 'missionId'`)
    .execute()
  return new Map(
    rows.map(r => [r.missionId, { games: r.seats, clearRate: r.seats > 0 ? r.clears / r.seats : null, avgTimeMs: r.avgTimeMs }]),
  )
}

export type AuditEntry = { at: Date; adminName: string | null; action: string; target: string; detail: unknown }

/** The schedule's audit log, newest first. */
export async function scheduleAudit(db: Kysely<Database>, limit = 200): Promise<AuditEntry[]> {
  const rows = await db
    .selectFrom('admin_audit as a')
    .leftJoin('user as u', 'u.id', 'a.admin_user_id')
    .select(['a.created_at', 'u.name', 'a.action', 'a.target', 'a.detail'])
    .where('a.action', 'like', 'missions.%')
    .orderBy('a.created_at', 'desc')
    .orderBy('a.id', 'desc')
    .limit(limit)
    .execute()
  return rows.map(r => ({ at: r.created_at, adminName: r.name, action: r.action, target: r.target, detail: r.detail }))
}
