import { log } from '../log.js'
import { Kysely, PostgresDialect } from 'kysely'
import pg from 'pg'
import type { Database } from './schema.js'

// Each db's pg pool, for the admin System page's connection counts (Kysely keeps it private)
const pools = new WeakMap<Kysely<Database>, pg.Pool>()

/** A query slower than this is logged as a warning, statement only (never its values). DB_SLOW_QUERY_MS, 0 turns it off. */
const SLOW_QUERY_MS = Number(process.env.DB_SLOW_QUERY_MS ?? 500)

export function createDb(url: string): Kysely<Database> {
  const pool = new pg.Pool({ connectionString: url })
  // An idle connection dropped by a Postgres restart is an 'error' on the pool; unhandled, it exits Node
  pool.on('error', err => log.error({ err }, 'idle database connection lost'))
  const db = new Kysely<Database>({
    dialect: new PostgresDialect({ pool }),
    log: event => {
      if (SLOW_QUERY_MS > 0 && event.queryDurationMillis >= SLOW_QUERY_MS)
        log.warn(
          { ms: Math.round(event.queryDurationMillis), sql: event.query.sql.slice(0, 500), failed: event.level === 'error' },
          'slow query',
        )
    },
  })
  pools.set(db, pool)
  return db
}

/** The pg pool behind a db made by createDb. */
export function poolOf(db: Kysely<Database>): pg.Pool | undefined {
  return pools.get(db)
}

/**
 * Takes the lock that keeps a second backend off this database, on a client of its own that
 * stays open for the process's life (the pool's connections come and go). null when another
 * backend holds it.
 */
export async function takeInstanceLock(url: string): Promise<pg.Client | null> {
  const client = new pg.Client({ connectionString: url })
  // Postgres restarting drops the lock: keep serving, but say so
  client.on('error', err => {
    log.error({ err }, 'Lost the lock that keeps a second backend off the database')
  })
  await client.connect()
  const { rows } = await client.query<{ ok: boolean }>(
    `SELECT pg_try_advisory_lock(hashtext('dartcade.instance.' || current_schema())) AS ok`,
  )
  if (rows[0]?.ok) return client
  await client.end()
  return null
}

export const url =
  process.env.DATABASE_URL ??
  (process.env.PGHOST
    ? `postgres://${process.env.PGUSER}:${process.env.PGPASSWORD}@${process.env.PGHOST}:${process.env.PGPORT ?? 5432}/${process.env.PGDATABASE}`
    : 'postgres://postgres:postgres@localhost:5432/dartcade')

export const db: Kysely<Database> = createDb(url)
