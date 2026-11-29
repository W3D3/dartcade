import { type Kysely, type NotNull } from 'kysely'
import { z } from 'zod'
import type { Database } from './schema.js'

/** A seat of a finished Dungeon run as its XP sees it: who sat there, the XP the run pays, darts thrown. */
export type DungeonRunSeat = { seat: number; userId: string | null; bot: boolean; xp: number; darts: number }

// What the module's summarize stores per seat (games/dungeon.ts)
const RunStats = z.object({ xp: z.number(), dartsThrown: z.number() }).catch({ xp: 0, dartsThrown: 0 })

/** A Dungeon run that finished and was not invalidated, with its seats; undefined otherwise. */
export async function finishedDungeonRun(
  db: Kysely<Database>,
  id: string,
): Promise<{ finishedAt: Date; seats: DungeonRunSeat[] } | undefined> {
  const game = await db
    .selectFrom('game_sessions')
    .select('finished_at')
    .where('id', '=', id)
    .where('game_id', '=', 'dungeon')
    .where('status', '=', 'finished')
    .where('invalidated_at', 'is', null)
    .where('finished_at', 'is not', null)
    .$narrowType<{ finished_at: NotNull }>()
    .executeTakeFirst()
  if (!game) return undefined
  const players = await db
    .selectFrom('game_players')
    .select(['seat', 'user_id', 'bot_level', 'stats'])
    .where('session_id', '=', id)
    .orderBy('seat')
    .execute()
  return {
    finishedAt: game.finished_at,
    seats: players.map(p => {
      const { xp, dartsThrown } = RunStats.parse(p.stats)
      return { seat: p.seat, userId: p.user_id, bot: p.bot_level !== null, xp, darts: dartsThrown }
    }),
  }
}
