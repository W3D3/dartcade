// The Dungeons & Darts art library (migration 081). Images are checked by dungeon/art.ts before they get here.
import type { Kysely } from 'kysely'
import type { Database } from './schema.js'

export type ArtRow = {
  slug: string
  name: string
  kind: 'png' | 'gif'
  width: number
  height: number
  bytes: number
  durationMs: number | null
  etag: string
  createdAt: Date
}

const LIST_COLUMNS = ['slug', 'name', 'kind', 'width', 'height', 'bytes', 'duration_ms', 'etag', 'created_at'] as const

const toRow = (r: {
  slug: string
  name: string
  kind: 'png' | 'gif'
  width: number
  height: number
  bytes: number
  duration_ms: number | null
  etag: string
  created_at: Date
}): ArtRow => ({
  slug: r.slug,
  name: r.name,
  kind: r.kind,
  width: r.width,
  height: r.height,
  bytes: r.bytes,
  durationMs: r.duration_ms,
  etag: r.etag,
  createdAt: r.created_at,
})

export async function listArt(db: Kysely<Database>): Promise<ArtRow[]> {
  const rows = await db.selectFrom('dungeon_art').select(LIST_COLUMNS).orderBy('name').execute()
  return rows.map(toRow)
}

export async function artCount(db: Kysely<Database>): Promise<number> {
  const r = await db
    .selectFrom('dungeon_art')
    .select(({ fn }) => fn.countAll<string>().as('n'))
    .executeTakeFirstOrThrow()
  return Number(r.n)
}

export type NewArt = {
  slug: string
  name: string
  png: Buffer
  gif: Buffer | null
  width: number
  height: number
  durationMs: number | null
  etag: string
  uploadedBy: string
}

/** Adds an image; 'exists' when the slug is taken, 'full' when the library already holds `cap` images. */
export async function insertArt(db: Kysely<Database>, a: NewArt, cap: number): Promise<ArtRow | 'exists' | 'full'> {
  return db.transaction().execute(async trx => {
    // One upload at a time, so two cannot both take the last place
    await trx.selectFrom('dungeon_art').select('id').forUpdate().execute()
    if (await trx.selectFrom('dungeon_art').select('id').where('slug', '=', a.slug).executeTakeFirst()) return 'exists'
    if ((await artCount(trx)) >= cap) return 'full'
    const row = await trx
      .insertInto('dungeon_art')
      .values({
        slug: a.slug,
        name: a.name,
        kind: a.gif ? 'gif' : 'png',
        static_png: a.png,
        animated_gif: a.gif,
        width: a.width,
        height: a.height,
        bytes: a.png.length + (a.gif?.length ?? 0),
        duration_ms: a.durationMs,
        etag: a.etag,
        uploaded_by: a.uploadedBy,
      })
      .returning(LIST_COLUMNS)
      .executeTakeFirstOrThrow()
    return toRow(row)
  })
}

export async function renameArt(db: Kysely<Database>, slug: string, name: string): Promise<ArtRow | undefined> {
  const row = await db.updateTable('dungeon_art').set({ name }).where('slug', '=', slug).returning(LIST_COLUMNS).executeTakeFirst()
  return row && toRow(row)
}

export async function deleteArt(db: Kysely<Database>, slug: string): Promise<boolean> {
  const r = await db.deleteFrom('dungeon_art').where('slug', '=', slug).executeTakeFirst()
  return r.numDeletedRows > 0n
}

/** The bytes of one image: the static PNG or the animated GIF (undefined: no such image or no GIF). */
export async function artBytes(
  db: Kysely<Database>,
  slug: string,
  form: 'png' | 'gif',
): Promise<{ bytes: Buffer; etag: string } | undefined> {
  const r = await db.selectFrom('dungeon_art').select(['static_png', 'animated_gif', 'etag']).where('slug', '=', slug).executeTakeFirst()
  const bytes = form === 'png' ? r?.static_png : r?.animated_gif
  return r && bytes ? { bytes, etag: r.etag } : undefined
}
