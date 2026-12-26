import type { Warn } from '../log.js'
import { games } from '../games/index.js'
import { noStats } from '../games/matchStats.js'
import { newSession, replayPooled, StoredConfigSchema, type LoggedInput } from '../session/replay.js'
import type {
  AtcDetail,
  Catch40Detail,
  CricketDetail,
  DungeonDetail,
  HiloDetail,
  MatchStats,
  MinigolfDetail,
  MissionDetail,
  P121Detail,
  ShanghaiDetail,
  KillerDetail,
  Bobs27Detail,
  DefuseDetail,
  SoccerDetail,
  X01Detail,
} from '../session/types.js'
import { getFinishedGame, getGameDetails, saveGameDetail, type HistoryGame } from '../db/history.js'
import { getSessionEvents } from '../db/queries.js'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'

export type Detail =
  | X01Detail
  | AtcDetail
  | MinigolfDetail
  | P121Detail
  | Catch40Detail
  | HiloDetail
  | CricketDetail
  | MissionDetail
  | ShanghaiDetail
  | KillerDetail
  | Bobs27Detail
  | SoccerDetail
  | DungeonDetail
  | DefuseDetail
type Built = { detail: Detail; stats: MatchStats }

// Bump when a mode's detail() or matchStats() output changes without its module version: every
// stored detail is then rebuilt on its next load
export const DETAIL_VERSION = 4

// The builds under way, so two first loads of a game replay it once
const building = new Map<string, Promise<Built | null>>()

/**
 * A finished game's detail and match stats: the stored ones if this code built them, else replayed
 * (buildDetail) and stored. Only the replay's result is stored: whatever can change later (the
 * invalidated mark) comes from the game row on each load.
 */
export async function storedDetail(db: Kysely<Database>, game: HistoryGame, warn: Warn): Promise<Built | null> {
  return (await storedDetails(db, [game], warn))[0]
}

/** The detail of a finished game by id (stored, else replayed once); null when it is not finished or has no module. */
export async function finishedDetail(db: Kysely<Database>, sessionId: string, warn: Warn): Promise<Detail | null> {
  const game = await getFinishedGame(db, sessionId)
  return game ? ((await storedDetail(db, game, warn))?.detail ?? null) : null
}

/** storedDetail for each game, in order: the stored ones read in one query, the rest replayed one by one. */
export async function storedDetails(db: Kysely<Database>, list: HistoryGame[], warn: Warn): Promise<(Built | null)[]> {
  const rows = await getGameDetails(
    db,
    list.map(g => g.id),
  )
  const out: (Built | null)[] = []
  for (const game of list) {
    const mod = games[game.game_id]
    if (!mod) {
      out.push(null)
      continue
    }
    const version = `${mod.version}.${DETAIL_VERSION}`
    const row = rows.get(game.id)
    out.push(row?.version === version ? { detail: row.detail, stats: row.stats } : await rebuild(db, game, version, warn))
  }
  return out
}

/** Replays the game and stores the result; two first loads of a game share one replay. */
function rebuild(db: Kysely<Database>, game: HistoryGame, version: string, warn: Warn): Promise<Built | null> {
  let pending = building.get(game.id)
  if (!pending) {
    pending = (async () => {
      const built = await buildDetail(game, await getSessionEvents(db, game.id), warn)
      if (built) await saveGameDetail(db, game.id, version, built)
      return built
    })().finally(() => building.delete(game.id))
    building.set(game.id, pending)
  }
  return pending
}

/** The game's per-mode detail and match stats, from replaying its input log; null if its mode is gone. */
export async function buildDetail(game: HistoryGame, events: LoggedInput[], warn: Warn): Promise<Built | null> {
  const mod = games[game.game_id]
  const config = StoredConfigSchema.safeParse(game.config)
  if (!mod || !config.success) return null
  const session = newSession({
    id: game.id,
    ownerUserId: '',
    boardId: null,
    module: mod,
    config: config.data,
    seats: game.seats.map(s => ({ name: s.name, userId: null, controllerUserId: '', boardId: null, boardName: null, bot: null })),
    seed: game.rng_seed,
    createdAt: game.created_at,
    version: game.game_version,
  })
  const { visits } = await replayPooled(session, events, warn)
  const final = session.committedState
  const stats = mod.matchStats?.(visits, final) ?? noStats()
  return { detail: mod.detail(visits, final), stats }
}
