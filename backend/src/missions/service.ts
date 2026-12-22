// What a finished mission game leaves behind: the player's best run (never a test run's), the daily
// and weekly slots it cleared (missions/sets.ts) and, else, by the rules of missions/rewards.ts, its XP.
// Missions count for no other stats (db/counts.ts gameCounts).
import type { Warn } from '../log.js'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { finishedMissionGame, getMission, recordBest, type FinishedMissionGame, type MissionRow } from '../db/missions.js'
import { creditXp, lockUser, paidOn, userTimeZone } from '../db/progression.js'
import type { GameEnded, GameEndedConsumer } from '../session/engine.js'
import { localDate } from '../shared/progression.js'
import { sameRules } from '../shared/missions/highscores.js'
import { missionReward } from './rewards.js'
import { clearSlots } from './sets.js'
import type { XpGainedMessage } from '../schema/lobby-ws.js'

export type MissionServiceDeps = {
  db: Kysely<Database>
  /** Whether missions.sets.enabled is on for the account: only then do its games clear daily and weekly slots. */
  setsEnabled: (userId: string) => Promise<boolean>
  push: (userId: string, msg: XpGainedMessage) => void | Promise<void>
  warn: Warn
}

export class MissionService implements GameEndedConsumer {
  constructor(private readonly deps: MissionServiceDeps) {}

  async onGameEnded(e: Pick<GameEnded, 'sessionId' | 'status' | 'gameId'>): Promise<void> {
    if (e.gameId !== 'mission' || e.status !== 'finished') return
    const { db } = this.deps
    const game = await finishedMissionGame(db, e.sessionId)
    if (!game || game.test) return
    const mission = await getMission(db, game.missionId)
    // Deleted since the start: nothing left to rank or pay for
    if (!mission) return
    // Each player on their own: a forfeit or a failed run of one changes nothing for the others
    for (const seat of game.seats) {
      // A run of rules changed since its start doesn't compare with the fresh highscores
      if (seat.completed && sameRules(game.mission, mission.mission))
        await recordBest(db, mission, seat.userId, seat.run, game.sessionId, game.finishedAt)
      const gained = await this.settle(game, mission, seat)
      if (!gained) continue
      try {
        await this.deps.push(seat.userId, gained)
      } catch (err) {
        this.deps.warn('xp push failed', { sessionId: game.sessionId, userId: seat.userId, err })
      }
    }
  }

  /** A game of a mission in the player's live daily or weekly slot pays by the slot only; else a completed run pays as a mission does. */
  private async settle(
    game: FinishedMissionGame,
    mission: MissionRow,
    seat: FinishedMissionGame['seats'][number],
  ): Promise<XpGainedMessage | null> {
    const { userId } = seat
    const sets = await this.deps.setsEnabled(userId)
    return this.deps.db.transaction().execute(async trx => {
      await lockUser(trx, userId)
      const timeZone = await userTimeZone(trx, userId)
      // A game of a mission in a live slot pays by the slot only, cleared now or before
      const slot = sets ? await clearSlots(trx, game, seat, timeZone) : null
      if (slot) return slot.gained
      if (!seat.completed) return null
      const reward = missionReward({
        completed: true,
        test: game.test,
        playerId: userId,
        authorId: mission.ownerUserId,
        visibility: mission.visibility,
        mission: game.mission,
        paidToday: await paidOn(trx, userId, 'mission', localDate(game.finishedAt, timeZone)),
      })
      if (!('xp' in reward)) return null
      // Keyed by the mission: a later completion of it pays nothing (creditXp gives null)
      await creditXp(
        trx,
        userId,
        { kind: 'mission', sourceId: mission.id, amount: reward.xp, meta: { sessionId: game.sessionId } },
        game.finishedAt,
      )
      return null
    })
  }
}
