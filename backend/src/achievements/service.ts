// Counts achievements when a game ends: loads the finished game, asks the pure rules (rules.ts)
// what each account's seat added, and writes the counts, the XP of every tier reached and the
// "this game is counted" mark in one transaction per account. Running it twice for a game changes
// nothing: the mark is unique per account and game.
import type { Warn } from '../log.js'
import type { Kysely } from 'kysely'
import { withSpan } from '../telemetry/trace.js'
import type { Database } from '../db/schema.js'
import * as q from '../db/achievements.js'
import * as xp from '../db/progression.js'
import { playerGame } from '../progression/service.js'
import { finishedDetail } from '../history/detail.js'
import { countdownGame } from './countdown.js'
import { countsFor, xpForTiers } from '../shared/achievements.js'
import { levelOf, localDate } from '../shared/progression.js'
import type { AchievementUnlockedMessage } from '../schema/lobby-ws.js'
import type { GameEnded } from '../session/engine.js'
import { achievementDeltas, biggestTierFirst } from './rules.js'

export type AchievementsDeps = {
  db: Kysely<Database>
  /** Whether achievements.enabled is on for the account: a game counts only for those it is on for. */
  enabled: (userId: string) => Promise<boolean>
  manualDarts?: (userId: string) => Promise<boolean>
  push: (userId: string, msg: AchievementUnlockedMessage) => void | Promise<void>
  warn: Warn
}

export class AchievementsService {
  constructor(private readonly deps: AchievementsDeps) {}

  async onGameEnded(e: Pick<GameEnded, 'sessionId' | 'status'>): Promise<void> {
    if (e.status === 'finished') await this.countGame(e.sessionId)
  }

  /** Counts the game for every account seated in it; where the flag is on it also pays the tiers' XP and pushes what was unlocked. */
  countGame(sessionId: string, opts: { backfill?: boolean } = {}): Promise<void> {
    return withSpan('achievements.count_game', { backfill: opts.backfill ?? false }, () => this.count(sessionId, opts))
  }

  private async count(sessionId: string, opts: { backfill?: boolean }): Promise<void> {
    const game = await xp.getXpGame(this.deps.db, sessionId)
    if (!game || !countsFor(game.gameId)) return
    const userIds = [...new Set(game.seats.flatMap(s => (s.userId !== null && !s.bot ? [s.userId] : [])))]
    const detail = await finishedDetail(this.deps.db, game.id, this.deps.warn)
    for (const userId of userIds) {
      // Counts are kept for everyone (turning the flag on later loses nothing); XP and the push only where it is on
      const paying = !opts.backfill && (await this.deps.enabled(userId))
      const player = playerGame(game, userId)
      if (!player) continue
      const manual = (await this.deps.manualDarts?.(userId)) ?? false
      const deltas = achievementDeltas(countdownGame(game, userId, player, detail, manual))
      const msg = await this.deps.db.transaction().execute(async trx => {
        await xp.lockUser(trx, userId)
        if (!(await q.claimGame(trx, userId, game.id))) return null
        const changed = (await q.addCounts(trx, userId, game.id, game.finishedAt, deltas)).filter(c => c.after > c.before)
        if (changed.length === 0) return null
        const unlocked = biggestTierFirst(
          changed.map(c => ({
            id: c.id,
            tier: c.after,
            count: c.count,
            from: c.before,
            xp: xpForTiers(c.before, c.after),
          })),
        )
        if (!paying) return null
        const day = localDate(game.finishedAt, await xp.userTimeZone(trx, userId))
        await xp.insertAwards(
          trx,
          userId,
          game.id,
          day,
          unlocked.map(u => ({
            kind: 'milestone',
            sourceType: 'achievement',
            sourceId: `${u.id}:${u.tier}`,
            amount: u.xp,
            meta: { achievement: u.id, tier: u.tier },
          })),
          game.finishedAt,
        )
        const { before, after } = await xp.addXp(
          trx,
          userId,
          unlocked.reduce((a, u) => a + u.xp, 0),
          game.finishedAt,
        )
        return {
          type: 'achievement.unlocked',
          sessionId: game.id,
          unlocked,
          levelBefore: levelOf(before).level,
          levelAfter: levelOf(after).level,
        } satisfies AchievementUnlockedMessage
      })
      if (msg) {
        try {
          await this.deps.push(userId, msg)
        } catch (err) {
          this.deps.warn('achievement push failed', { sessionId, userId, err })
        }
      }
    }
  }

  /**
   * Counts the finished games nobody has counted yet (from before achievements, or of a mode added to
   * them since), no XP, no push. A restart resumes: counted games are left out.
   */
  async backfill(): Promise<number> {
    const ids = await q.uncountedGameIds(this.deps.db)
    for (const id of ids) await this.countGame(id, { backfill: true })
    return ids.length
  }

  /**
   * Recounts one achievement from the games already counted, once, after its rule changed: the count
   * is set to what the new rule gives, so it can go down. No XP, no push.
   */
  async recount(id: string): Promise<boolean> {
    if (!(await q.needsRecount(this.deps.db, id))) return false
    const byGame = new Map<string, string[]>()
    for (const { userId, gameId } of await q.countedGames(this.deps.db)) byGame.set(gameId, [...(byGame.get(gameId) ?? []), userId])
    const totals = new Map<string, number>()
    for (const [gameId, userIds] of byGame) {
      const game = await xp.getXpGame(this.deps.db, gameId)
      if (!game || !countsFor(game.gameId)) continue
      const detail = await finishedDetail(this.deps.db, game.id, this.deps.warn)
      for (const userId of userIds) {
        const player = playerGame(game, userId)
        if (!player) continue
        const manual = (await this.deps.manualDarts?.(userId)) ?? false
        const by = achievementDeltas(countdownGame(game, userId, player, detail, manual)).get(id) ?? 0
        if (by > 0) totals.set(userId, (totals.get(userId) ?? 0) + by)
      }
    }
    await q.setCounts(this.deps.db, id, totals)
    await q.markRecounted(this.deps.db, id)
    return true
  }
}
