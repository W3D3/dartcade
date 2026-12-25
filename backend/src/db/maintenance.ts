// The one maintenance notice an admin posts for every user (migration 107; API api/maintenance.ts).
import type { Kysely } from 'kysely'
import type { Database } from './schema.js'

export type StoredNotice = {
  message: string
  tone: 'info' | 'warning'
  startsAt: Date | null
  endsAt: Date | null
  updatedBy: string | null
  updatedAt: Date
}

export async function getNotice(db: Kysely<Database>): Promise<StoredNotice | null> {
  const r = await db.selectFrom('maintenance_notice').selectAll().executeTakeFirst()
  if (!r) return null
  return {
    message: r.message,
    tone: r.tone,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    updatedBy: r.updated_by,
    updatedAt: r.updated_at,
  }
}

/** Replaces the notice and writes its admin_audit row, in one transaction. */
export async function saveNotice(db: Kysely<Database>, n: Omit<StoredNotice, 'updatedAt' | 'updatedBy'>, by: string): Promise<void> {
  const values = {
    message: n.message,
    tone: n.tone,
    starts_at: n.startsAt,
    ends_at: n.endsAt,
    updated_by: by,
    updated_at: new Date(),
  }
  await db.transaction().execute(async tx => {
    await tx
      .insertInto('maintenance_notice')
      .values(values)
      .onConflict(oc => oc.column('id').doUpdateSet(values))
      .execute()
    await tx
      .insertInto('admin_audit')
      .values({ admin_user_id: by, action: 'maintenance.set', target: 'maintenance', detail: JSON.stringify(n) })
      .execute()
  })
}

/** Takes the notice down and writes its admin_audit row; nothing is audited when there was none. */
export async function clearNotice(db: Kysely<Database>, by: string): Promise<void> {
  await db.transaction().execute(async tx => {
    const gone = await tx.deleteFrom('maintenance_notice').returning('message').executeTakeFirst()
    if (!gone) return
    await tx
      .insertInto('admin_audit')
      .values({ admin_user_id: by, action: 'maintenance.clear', target: 'maintenance', detail: JSON.stringify(gone) })
      .execute()
  })
}
