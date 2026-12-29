// Seasons as the admin page manages them (migration 115; rules shared/seasons.ts, API api/adminSeasons.ts).
// Every write takes the seasons table's lock and writes its admin_audit row in one transaction, so two
// admins can't both create season 3 or start two seasons at once.
import { sql, type Kysely } from 'kysely'
import type { Database } from './schema.js'
import { seasonProblem, seasonStatus, type SeasonDraft, type SeasonStatus } from '../shared/seasons.js'

export type StoredSeason = { id: number; name: string; track: string; startsAt: Date; endsAt: Date }
export type AdminSeasonRow = StoredSeason & { status: SeasonStatus; players: number }

async function all(db: Kysely<Database>): Promise<StoredSeason[]> {
  const rows = await db.selectFrom('seasons').select(['id', 'name', 'track', 'starts_at', 'ends_at']).orderBy('id').execute()
  return rows.map(r => ({ id: r.id, name: r.name, track: r.track, startsAt: r.starts_at, endsAt: r.ends_at }))
}

/** Every season, newest first, with its status and how many players earned XP in it. */
export async function listSeasons(db: Kysely<Database>, now: Date): Promise<AdminSeasonRow[]> {
  const [seasons, counts] = await Promise.all([
    all(db),
    db
      .selectFrom('season_progress')
      .select(['season_id', sql<number>`count(*)::int`.as('n')])
      .where('xp', '>', 0)
      .groupBy('season_id')
      .execute(),
  ])
  const players = new Map(counts.map(c => [c.season_id, c.n]))
  return seasons.map(s => ({ ...s, status: seasonStatus(s, seasons, now), players: players.get(s.id) ?? 0 })).sort((a, b) => b.id - a.id)
}

type Change = { ok: StoredSeason } | { problem: string } | 'not-found'

async function lockedWrite(
  db: Kysely<Database>,
  adminId: string,
  write: (
    tx: Kysely<Database>,
    seasons: StoredSeason[],
  ) => Promise<{ action: string; season: StoredSeason } | { problem: string } | 'not-found'>,
): Promise<Change> {
  return db.transaction().execute(async tx => {
    await sql`LOCK TABLE seasons IN SHARE ROW EXCLUSIVE MODE`.execute(tx)
    const done = await write(tx, await all(tx))
    if (done === 'not-found') return 'not-found'
    if ('problem' in done) return done
    await tx
      .insertInto('admin_audit')
      .values({ admin_user_id: adminId, action: done.action, target: `season:${done.season.id}`, detail: JSON.stringify(done.season) })
      .execute()
    return { ok: done.season }
  })
}

const values = (d: SeasonDraft) => ({ name: d.name.trim(), track: d.track, starts_at: d.startsAt, ends_at: d.endsAt })
const stored = (id: number, d: SeasonDraft): StoredSeason => ({
  id,
  name: d.name.trim(),
  track: d.track,
  startsAt: d.startsAt,
  endsAt: d.endsAt,
})

/** A new season, numbered after the last one. */
export function createSeason(db: Kysely<Database>, adminId: string, draft: SeasonDraft, now: Date): Promise<Change> {
  return lockedWrite(db, adminId, async (tx, seasons) => {
    const problem = seasonProblem(draft, null, seasons, now)
    if (problem) return { problem }
    const id = Math.max(0, ...seasons.map(s => s.id)) + 1
    await tx
      .insertInto('seasons')
      .values({ id, ...values(draft) })
      .execute()
    return { action: 'season.create', season: stored(id, draft) }
  })
}

/** Changes a season: any time its name and planned end, while it is scheduled also its start and track. */
export function updateSeason(db: Kysely<Database>, adminId: string, id: number, draft: SeasonDraft, now: Date): Promise<Change> {
  return lockedWrite(db, adminId, async (tx, seasons) => {
    const editing = seasons.find(s => s.id === id)
    if (!editing) return 'not-found'
    const problem = seasonProblem(draft, editing, seasons, now)
    if (problem) return { problem }
    await tx.updateTable('seasons').set(values(draft)).where('id', '=', id).execute()
    return { action: 'season.update', season: stored(id, draft) }
  })
}

/** Starts the next scheduled season now, which ends the current one. */
export function startSeason(db: Kysely<Database>, adminId: string, id: number, now: Date): Promise<Change> {
  return lockedWrite(db, adminId, async (tx, seasons) => {
    const season = seasons.find(s => s.id === id)
    if (!season) return 'not-found'
    const next = seasons
      .filter(s => s.startsAt > now)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
      .at(0)
    if (next?.id !== id) return { problem: 'Only the next scheduled season can start now.' }
    const endsAt = season.endsAt > now ? season.endsAt : new Date(now.getTime() + 1)
    await tx.updateTable('seasons').set({ starts_at: now, ends_at: endsAt }).where('id', '=', id).execute()
    return { action: 'season.start', season: { ...season, startsAt: now, endsAt } }
  })
}

/** Deletes a season that hasn't started. */
export function deleteSeason(db: Kysely<Database>, adminId: string, id: number, now: Date): Promise<Change> {
  return lockedWrite(db, adminId, async (tx, seasons) => {
    const season = seasons.find(s => s.id === id)
    if (!season) return 'not-found'
    if (season.startsAt <= now || seasonStatus(season, seasons, now) === 'current')
      return { problem: 'Only a season that hasn’t started can be deleted.' }
    if (seasons.some(s => s.id > id)) return { problem: 'Delete the later seasons first.' }
    await tx.deleteFrom('seasons').where('id', '=', id).execute()
    return { action: 'season.delete', season }
  })
}
