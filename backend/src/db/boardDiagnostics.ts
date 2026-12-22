import { sql, type Kysely } from 'kysely'
import type { components } from '../schema/api.js'
import type { Database } from './schema.js'
import type { BridgeHelloData } from '../schema/types.js'

export type BridgeDiagnostics = components['schemas']['BridgeDiagnostics']
type BridgeBreakdown = components['schemas']['AdminSystem']['bridges']
/** What the admin Bridges page keeps of a bridge's hello. */
export type KeptHello = { source: NonNullable<BridgeHelloData['source']>; level: number }

/** Keeps a board's latest bridge.diagnostics, replacing the one before. */
export async function saveDiagnostics(db: Kysely<Database>, boardId: string, diagnostics: BridgeDiagnostics, at: Date): Promise<void> {
  await db
    .updateTable('boards')
    .set({ diagnostics: JSON.stringify(diagnostics), diagnostics_at: at })
    .where('id', '=', boardId)
    .execute()
}

/** What its bridge said in a hello (source, level) and when, or only when it was last connected (on disconnect). */
export async function saveBridgeSeen(db: Kysely<Database>, boardId: string, at: Date, hello?: KeptHello): Promise<void> {
  await db
    .updateTable('boards')
    .set({ bridge_seen_at: at, ...(hello && { bridge_source: hello.source, bridge_level: hello.level }) })
    .where('id', '=', boardId)
    .execute()
}

/** The latest report of every board the user owns, by board name, for a bug report. */
export async function ownDiagnostics(
  db: Kysely<Database>,
  userId: string,
): Promise<{ id: string; name: string; diagnostics: BridgeDiagnostics | null; diagnosticsAt: Date | null }[]> {
  return db
    .selectFrom('boards')
    .select(['id', 'name', 'diagnostics', 'diagnostics_at as diagnosticsAt'])
    .where('owner_user_id', '=', userId)
    .orderBy('created_at')
    .execute()
}

/** The boards whose bridge reported since `since`, counted by bridge version, Board Manager version and flavour, and OS. */
export async function bridgeBreakdown(db: Kysely<Database>, since: Date): Promise<BridgeBreakdown> {
  const field = <T extends string = string>(key: string) => sql<T>`diagnostics->>${key}`
  const rows = await db
    .selectFrom('boards')
    .select([
      field('bridge_version').as('bridgeVersion'),
      field('bm_version').as('bmVersion'),
      field<BridgeDiagnostics['bm_flavour']>('bm_flavour').as('bmFlavour'),
      field('os').as('os'),
      eb => eb.fn.countAll<string>().as('boards'),
    ])
    .where('diagnostics_at', '>=', since)
    .groupBy(['bridgeVersion', 'bmVersion', 'bmFlavour', 'os'])
    .orderBy('boards', 'desc')
    .execute()
  return rows.map(r => ({ ...r, boards: Number(r.boards) }))
}

/** Whether the board's owner lets the backend keep its bridge's telemetry. */
export async function telemetryEnabled(db: Kysely<Database>, boardId: string): Promise<boolean> {
  const row = await db.selectFrom('boards').select('telemetry_enabled').where('id', '=', boardId).executeTakeFirst()
  return row?.telemetry_enabled ?? false
}

export async function setTelemetry(db: Kysely<Database>, boardId: string, on: boolean): Promise<void> {
  await db.updateTable('boards').set({ telemetry_enabled: on }).where('id', '=', boardId).execute()
}

/** Every board with what the admin Bridges page reads from the database: its owner, channel, last diagnostics and hello. */
export async function allBridges(db: Kysely<Database>) {
  return db
    .selectFrom('boards')
    .innerJoin('user', 'user.id', 'boards.owner_user_id')
    .select([
      'boards.id',
      'boards.name',
      'boards.created_at as createdAt',
      'user.id as ownerId',
      'user.name as ownerName',
      'boards.bridge_channel as channel',
      'boards.diagnostics',
      'boards.diagnostics_at as diagnosticsAt',
      'boards.bridge_source as source',
      'boards.bridge_level as level',
      'boards.bridge_seen_at as seenAt',
    ])
    .execute()
}
export type BridgeBoard = Awaited<ReturnType<typeof allBridges>>[number]
