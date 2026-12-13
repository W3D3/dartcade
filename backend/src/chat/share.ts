// A shared game's or leg's card (docs/superpowers/specs/2026-12-13-chat-sharing-and-groups.md), made
// once when it is shared, from the game as its sharer sees it.
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import type { components } from '../schema/api.js'
import { getViewableGame } from '../db/history.js'
import { storedDetail } from '../history/detail.js'
import type { Warn } from '../log.js'
import { perVisitAverage } from '../shared/darts.js'

type Preview = components['schemas']['ChatSharePreview']

/** The card for a finished, valid game the user played, or one of its X01 legs; null when they may not share it. */
export async function sharePreview(
  db: Kysely<Database>,
  userId: string,
  share: { gameId: string; leg?: number },
  warn: Warn,
): Promise<Preview | null> {
  const game = await getViewableGame(db, share.gameId, userId)
  if (!game || game.mySeat === null || game.invalidated) return null
  const preview: Preview = {
    mode: game.game_id,
    config: game.config,
    finishedAt: game.finished_at.toISOString(),
    seat: game.mySeat,
    players: game.seats.map(s => ({
      name: s.name,
      placement: s.placement,
      ...('legsWon' in s.stats && { legsWon: s.stats.legsWon }),
      ...('average' in s.stats && { average: s.stats.average }),
    })),
  }
  if (share.leg === undefined) return preview
  const detail = (await storedDetail(db, game, warn))?.detail
  const leg = detail?.mode === 'x01' ? detail.legs.find(l => l.leg === share.leg) : undefined
  if (!leg || leg.winner === null) return null
  const visits = leg.visits.filter(v => v.seat === leg.winner)
  const darts = visits.flatMap(v => v.darts)
  return {
    ...preview,
    leg: {
      index: leg.leg,
      winner: leg.winner,
      darts: darts.length,
      average:
        perVisitAverage(
          visits.reduce((n, v) => n + v.scored, 0),
          darts.length,
        ) ?? 0,
      checkout: visits.at(-1)?.scored ?? 0,
      coords: darts.flatMap(d => (d.coords ? [d.coords] : [])),
    },
  }
}
