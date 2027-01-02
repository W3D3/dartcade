// Webhooks and their delivery log (migration 116). Every read and write of a webhook is scoped by its
// owner, so another player's id reads as missing.
import { randomUUID } from 'node:crypto'
import { sql, type Kysely, type Selectable } from 'kysely'
import type { WebhookEventKind } from '../shared/webhooks/events.js'
import { WEBHOOK_LIMITS } from '../shared/webhooks/rules.js'
import type { Database, WebhooksTable } from './schema.js'

export type WebhookRow = Selectable<WebhooksTable>

/** What a save writes: everything the player sets (headers with their values filled in). */
export type WebhookFields = Pick<
  WebhookRow,
  | 'name'
  | 'enabled'
  | 'event'
  | 'conditions'
  | 'target'
  | 'board_id'
  | 'method'
  | 'url'
  | 'headers'
  | 'body_type'
  | 'body'
  | 'timeout_ms'
  | 'retries'
  | 'cooldown_s'
  | 'signing_secret'
  | 'others_names'
>

/** Failed deliveries in a row that pause a webhook. */
export const PAUSE_AFTER = 20
/** Deliveries kept per webhook, and for how long. */
export const LOG_KEEP = { perWebhook: 50, days: 30 } as const

/** Turning a webhook on clears a pause and its failure count. */
const resume = (enabled: boolean) => (enabled ? { paused_reason: null, consecutive_failures: 0 } : {})

/** A saved webhook's own settings, to copy it. */
export const rowFields = ({
  name,
  enabled,
  event,
  conditions,
  target,
  board_id,
  method,
  url,
  headers,
  body_type,
  body,
  timeout_ms,
  retries,
  cooldown_s,
  signing_secret,
  others_names,
}: WebhookRow): WebhookFields => ({
  name,
  enabled,
  event,
  conditions,
  target,
  board_id,
  method,
  url,
  headers,
  body_type,
  body,
  timeout_ms,
  retries,
  cooldown_s,
  signing_secret,
  others_names,
})

const json = (fields: WebhookFields) => ({
  ...fields,
  conditions: JSON.stringify(fields.conditions),
  headers: JSON.stringify(fields.headers),
})

export function listWebhooks(db: Kysely<Database>, userId: string): Promise<WebhookRow[]> {
  return db.selectFrom('webhooks').selectAll().where('user_id', '=', userId).orderBy('created_at').orderBy('id').execute()
}

export async function getWebhook(db: Kysely<Database>, userId: string, id: string): Promise<WebhookRow | null> {
  return (await db.selectFrom('webhooks').selectAll().where('id', '=', id).where('user_id', '=', userId).executeTakeFirst()) ?? null
}

/** Adds a webhook, or null when the player has the most they may (checked under a lock on their rows). */
export function insertWebhook(db: Kysely<Database>, userId: string, fields: WebhookFields): Promise<WebhookRow | null> {
  return db.transaction().execute(async tx => {
    await sql`SELECT pg_advisory_xact_lock(hashtext(${`webhooks:${userId}`}))`.execute(tx)
    const { n } = await tx
      .selectFrom('webhooks')
      .select(eb => eb.fn.countAll<string>().as('n'))
      .where('user_id', '=', userId)
      .executeTakeFirstOrThrow()
    if (Number(n) >= WEBHOOK_LIMITS.perUser) return null
    return tx
      .insertInto('webhooks')
      .values({ id: randomUUID(), user_id: userId, ...json(fields) })
      .returningAll()
      .executeTakeFirstOrThrow()
  })
}

/** Saves a webhook; turning it on clears a pause and its failure count. */
export async function updateWebhook(db: Kysely<Database>, userId: string, id: string, fields: WebhookFields): Promise<WebhookRow | null> {
  const row = await db
    .updateTable('webhooks')
    .set({ ...json(fields), ...resume(fields.enabled), updated_at: new Date() })
    .where('id', '=', id)
    .where('user_id', '=', userId)
    .returningAll()
    .executeTakeFirst()
  return row ?? null
}

export async function setEnabled(db: Kysely<Database>, userId: string, id: string, enabled: boolean): Promise<WebhookRow | null> {
  const row = await db
    .updateTable('webhooks')
    .set({ enabled, ...resume(enabled), updated_at: new Date() })
    .where('id', '=', id)
    .where('user_id', '=', userId)
    .returningAll()
    .executeTakeFirst()
  return row ?? null
}

export async function setSecret(db: Kysely<Database>, userId: string, id: string, secret: string | null): Promise<boolean> {
  const r = await db
    .updateTable('webhooks')
    .set({ signing_secret: secret, updated_at: new Date() })
    .where('id', '=', id)
    .where('user_id', '=', userId)
    .executeTakeFirst()
  return r.numUpdatedRows > 0n
}

export async function deleteWebhook(db: Kysely<Database>, userId: string, id: string): Promise<boolean> {
  const r = await db.deleteFrom('webhooks').where('id', '=', id).where('user_id', '=', userId).executeTakeFirst()
  return r.numDeletedRows > 0n
}

/** The webhooks on, of these players, for these events: the ones a game step may fire. */
export async function firingWebhooks(db: Kysely<Database>, userIds: string[], events: WebhookEventKind[]): Promise<WebhookRow[]> {
  if (userIds.length === 0 || events.length === 0) return []
  return db
    .selectFrom('webhooks')
    .selectAll()
    .where('user_id', 'in', userIds)
    .where('event', 'in', events)
    .where('enabled', '=', true)
    .execute()
}

export type Delivery = {
  event: string
  test: boolean
  /** Whether it moves the failure count: a real try does; a test or a fire the server's own limits dropped doesn't. */
  counts: boolean
  via: 'remote' | 'local'
  ok: boolean
  status: number | null
  durationMs: number
  error: string | null
  excerpt: string | null
}

/** Logs a delivery and keeps the webhook's last result; a counted failure that makes PAUSE_AFTER in
 *  a row pauses it. True when this one paused it. */
export async function recordDelivery(db: Kysely<Database>, webhookId: string, d: Delivery): Promise<boolean> {
  return db.transaction().execute(async tx => {
    await tx
      .insertInto('webhook_deliveries')
      .values({
        webhook_id: webhookId,
        event: d.event,
        test: d.test,
        via: d.via,
        ok: d.ok,
        status: d.status,
        duration_ms: d.durationMs,
        error: d.error,
        excerpt: d.excerpt,
      })
      .execute()
    const failures = !d.counts ? sql<number>`consecutive_failures` : d.ok ? sql<number>`0` : sql<number>`consecutive_failures + 1`
    const row = await tx
      .updateTable('webhooks')
      .set({ last_at: new Date(), last_ok: d.ok, last_status: d.status, last_error: d.error, consecutive_failures: failures })
      .where('id', '=', webhookId)
      .returning(['consecutive_failures', 'enabled'])
      .executeTakeFirst()
    if (!d.counts || !row || !row.enabled || row.consecutive_failures < PAUSE_AFTER) return false
    await tx.updateTable('webhooks').set({ enabled: false, paused_reason: 'failing' }).where('id', '=', webhookId).execute()
    return true
  })
}

export function listDeliveries(db: Kysely<Database>, webhookId: string) {
  return db
    .selectFrom('webhook_deliveries')
    .selectAll()
    .where('webhook_id', '=', webhookId)
    .orderBy('at', 'desc')
    .orderBy('id', 'desc')
    .limit(LOG_KEEP.perWebhook)
    .execute()
}

/** The 5-minute sweep: the last LOG_KEEP.perWebhook per webhook, none older than LOG_KEEP.days. */
export async function pruneDeliveries(db: Kysely<Database>): Promise<void> {
  await sql`
    DELETE FROM webhook_deliveries d USING (
      SELECT id, row_number() OVER (PARTITION BY webhook_id ORDER BY at DESC, id DESC) AS n FROM webhook_deliveries
    ) r
    WHERE d.id = r.id AND (r.n > ${LOG_KEEP.perWebhook} OR d.at < now() - make_interval(days => ${LOG_KEEP.days}))
  `.execute(db)
}
