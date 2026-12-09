// Dungeon content an admin edits at runtime (migration 080): each part's saved document. The admin API
// (api/adminDungeon.ts) writes it and reloads the live content (games/dungeonContent.ts); index.ts loads
// it at startup.
import type { Kysely } from 'kysely'
import {
  checkArtifacts,
  checkEnemies,
  checkSegments,
  type ArtifactsDoc,
  type ContentPart,
  type EnemiesDoc,
  type SavedContent,
  type SegmentsDoc,
} from '../shared/dungeon/content/overrides.js'
import type { Database } from './schema.js'

/** A part's saved document as stored (unchecked), who saved it (their name) and when; null before the first save. */
export async function savedRow(db: Kysely<Database>, part: ContentPart): Promise<{ doc: unknown; by: string | null; at: Date } | null> {
  const row = await db
    .selectFrom('dungeon_content as c')
    .leftJoin('user as u', 'u.id', 'c.updated_by')
    .select(['c.doc', 'c.updated_at', 'u.name'])
    .where('c.part', '=', part)
    .executeTakeFirst()
  return row ? { doc: row.doc, by: row.name, at: row.updated_at } : null
}

/** Saves a part's document (already checked against its schema), with an audit row. */
export async function saveContent(
  db: Kysely<Database>,
  part: ContentPart,
  doc: SegmentsDoc | EnemiesDoc | ArtifactsDoc,
  by: string,
): Promise<void> {
  const values = { doc: JSON.stringify(doc), updated_by: by, updated_at: new Date() }
  await db.transaction().execute(async trx => {
    await trx
      .insertInto('dungeon_content')
      .values({ part, ...values })
      .onConflict(oc => oc.column('part').doUpdateSet(values))
      .execute()
    await trx
      .insertInto('admin_audit')
      .values({ admin_user_id: by, action: 'dungeon.content.save', target: part, detail: values.doc })
      .execute()
  })
}

/** Every part's saved document. One the schema no longer accepts (the code changed since) counts as none. */
export async function savedContent(db: Kysely<Database>): Promise<SavedContent> {
  const rows = await db.selectFrom('dungeon_content').select(['part', 'doc']).execute()
  const doc = (part: ContentPart) => rows.find(r => r.part === part)?.doc ?? null
  const segments = doc('segments')
  const enemies = doc('enemies')
  const artifacts = doc('artifacts')
  return {
    segments: segments === null ? null : checkSegments(segments).doc,
    enemies: enemies === null ? null : checkEnemies(enemies).doc,
    artifacts: artifacts === null ? null : checkArtifacts(artifacts).doc,
  }
}
