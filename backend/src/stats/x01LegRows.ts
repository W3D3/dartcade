// x01_legs: every seat's legs of a finished X01 game, from its stored detail, so "your last 100
// legs" (db/ranked.ts recentX01Legs) is one indexed read. Written when the game finishes, and at
// boot for the games finished before (or whose write failed).
import { sql, type Insertable, type Kysely } from 'kysely'
import { x01LegsBackfill } from '../db/ranked.js'
import type { Database, X01LegsTable } from '../db/schema.js'
import { getFinishedGame, type HistoryGame } from '../db/history.js'
import { storedDetail } from '../history/detail.js'
import type { LogFields, Warn } from '../log.js'
import type { X01Detail } from '../session/types.js'
import { seatLegs } from './x01Legs.js'

/** One row per seat and leg it threw in: its darts, points, darts at a one-dart finish and checkout. */
export function legRows(game: Pick<HistoryGame, 'id' | 'config' | 'seats'>, detail: X01Detail): Insertable<X01LegsTable>[] {
  return game.seats.flatMap(({ seat }) =>
    seatLegs(game.config, detail, seat).map(({ leg, visits }) => ({
      session_id: game.id,
      seat,
      leg,
      darts: visits.reduce((n, v) => n + v.darts.length, 0),
      points: visits.reduce((n, v) => n + v.scored, 0),
      tries: visits.reduce((n, v) => n + v.darts.filter(d => d.target !== null).length, 0),
      checkout: visits.find(v => v.checkout)?.scored ?? null,
    })),
  )
}

/** Replaces the game's rows; nothing for a game that isn't X01. */
export async function storeX01Legs(db: Kysely<Database>, game: HistoryGame, warn: Warn): Promise<void> {
  if (game.game_id !== 'x01') return
  const detail = (await storedDetail(db, game, warn))?.detail
  if (detail?.mode !== 'x01') return
  const rows = legRows(game, detail)
  await db.transaction().execute(async tx => {
    await tx.deleteFrom('x01_legs').where('session_id', '=', game.id).execute()
    if (rows.length) await tx.insertInto('x01_legs').values(rows).execute()
  })
}

const BACKFILL_BATCH = 200
const BACKFILL_PAUSE_MS = 20

/**
 * Writes the rows of every finished X01 game someone threw darts in that has none yet, newest
 * first, `batch` games a query and one at a time, pausing between games, then marks the backfill
 * done (x01LegsBackfill). Restartable: a game with rows is done, and a rewrite replaces them. A
 * game that fails is counted and passed (the cursor moves on), so it is retried at the next boot.
 */
export async function backfillX01Legs(
  db: Kysely<Database>,
  warn: Warn,
  info: (message: string, fields: LogFields) => void,
  batch = BACKFILL_BATCH,
): Promise<{ games: number; failed: number }> {
  let games = 0
  let failed = 0
  let after: { finished_at: Date; id: string } | null = null
  for (;;) {
    let q = db
      .selectFrom('game_sessions as g')
      .select(['g.id', sql<Date>`g.finished_at`.as('finished_at')])
      .where('g.game_id', '=', 'x01')
      .where('g.status', '=', 'finished')
      .where('g.finished_at', 'is not', null)
      .where(eb =>
        eb.exists(
          eb
            .selectFrom('game_players as p')
            .select('p.seat')
            .whereRef('p.session_id', '=', 'g.id')
            .where(sql<boolean>`(p.stats->>'dartsThrown')::int > 0`),
        ),
      )
      .where(eb => eb.not(eb.exists(eb.selectFrom('x01_legs as l').select('l.leg').whereRef('l.session_id', '=', 'g.id'))))
      .orderBy('g.finished_at', 'desc')
      .orderBy('g.id', 'desc')
      .limit(batch)
    if (after) q = q.where(sql<boolean>`(g.finished_at, g.id) < (${after.finished_at}, ${after.id})`)
    const rows = await q.execute()
    for (const row of rows) {
      // A pause, not just a yield: live games and requests come first
      await new Promise(resolve => setTimeout(resolve, BACKFILL_PAUSE_MS))
      try {
        const game = await getFinishedGame(db, row.id)
        if (game) await storeX01Legs(db, game, warn)
        games++
      } catch (err) {
        failed++
        warn('x01 legs backfill: a game failed', { err })
      }
    }
    if (rows.length < batch) break
    const last = rows[rows.length - 1]
    after = { finished_at: last.finished_at, id: last.id }
    info('x01 legs backfill', { games, failed })
  }
  x01LegsBackfill.done = true
  return { games, failed }
}
