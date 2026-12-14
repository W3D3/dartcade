import { sql, type Kysely } from 'kysely'
import type { Database, WinSoundKind } from './schema.js'

export type WinSoundRow = { kind: WinSoundKind; size: number; created_at: Date }

/** The user's win sounds, without their bytes. */
export function listWinSounds(db: Kysely<Database>, userId: string): Promise<WinSoundRow[]> {
  return db.selectFrom('user_sounds').select(['kind', 'size', 'created_at']).where('user_id', '=', userId).execute()
}

export function getWinSound(
  db: Kysely<Database>,
  userId: string,
  kind: WinSoundKind,
): Promise<{ bytes: Buffer; mime: string } | undefined> {
  return db.selectFrom('user_sounds').select(['bytes', 'mime']).where('user_id', '=', userId).where('kind', '=', kind).executeTakeFirst()
}

/** Stores the user's sound of this kind, replacing the one they had. */
export async function putWinSound(
  db: Kysely<Database>,
  userId: string,
  kind: WinSoundKind,
  mime: string,
  bytes: Buffer,
): Promise<WinSoundRow> {
  return db
    .insertInto('user_sounds')
    .values({ user_id: userId, kind, mime, size: bytes.length, bytes })
    .onConflict(oc => oc.columns(['user_id', 'kind']).doUpdateSet({ mime, size: bytes.length, bytes, created_at: new Date() }))
    .returning(['kind', 'size', 'created_at'])
    .executeTakeFirstOrThrow()
}

/** False when the user had no sound of this kind. */
export async function deleteWinSound(db: Kysely<Database>, userId: string, kind: WinSoundKind): Promise<boolean> {
  const res = await db.deleteFrom('user_sounds').where('user_id', '=', userId).where('kind', '=', kind).executeTakeFirst()
  return res.numDeletedRows > 0n
}

/** Bytes the user's win sounds hold. */
export async function winSoundUsage(db: Kysely<Database>, userId: string): Promise<number> {
  const row = await db
    .selectFrom('user_sounds')
    .select(sql<string>`coalesce(sum(size), 0)`.as('bytes'))
    .where('user_id', '=', userId)
    .executeTakeFirstOrThrow()
  return Number(row.bytes)
}
