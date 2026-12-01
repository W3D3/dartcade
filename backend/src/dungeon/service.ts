// Pays a finished Dungeon run's XP (shared/dungeon/xp.ts) to every account that played a hero in it:
// once per account and run (the ledger row is keyed by the session, so a replay or a second end pays
// nothing), less for the day's third and later runs (dungeonPayout), and tells the account's pages on
// /ws/me as a game's XP does. Nobody is paid for a run with a bot in it, nor a hero who threw no dart;
// guests have no account to pay.
import type { Kysely } from 'kysely'
import { xpGranted } from '../telemetry/metrics.js'
import type { Database } from '../db/schema.js'
import { finishedDungeonRun } from '../db/dungeonRuns.js'
import { creditXp, lockUser, paidOn, userTimeZone } from '../db/progression.js'
import type { XpGainedMessage } from '../schema/lobby-ws.js'
import type { GameEnded, GameEndedConsumer } from '../session/engine.js'
import { dungeonPayout } from '../shared/dungeon/xp.js'
import { levelOf, localDate } from '../shared/progression.js'

export type DungeonXpDeps = {
  db: Kysely<Database>
  /** Whether progression.enabled is on for the account: the run pays only those it is on for. */
  enabled: (userId: string) => Promise<boolean>
  push: (userId: string, msg: XpGainedMessage) => void | Promise<void>
  warn: (message: string, details: unknown) => void
}

export class DungeonXpService implements GameEndedConsumer {
  constructor(private readonly deps: DungeonXpDeps) {}

  async onGameEnded(e: Pick<GameEnded, 'sessionId' | 'status' | 'gameId'>): Promise<void> {
    if (e.gameId !== 'dungeon' || e.status !== 'finished') return
    const run = await finishedDungeonRun(this.deps.db, e.sessionId)
    if (!run || run.seats.some(s => s.bot)) return
    const earned = new Map<string, number>()
    for (const s of run.seats) if (s.userId !== null && s.darts > 0 && s.xp > 0) earned.set(s.userId, s.xp)
    for (const [userId, xp] of earned) {
      if (!(await this.deps.enabled(userId))) continue
      const gained = await this.pay(e.sessionId, run.finishedAt, userId, xp)
      if (!gained) continue
      xpGranted.add(gained.total, { source: 'dungeon' })
      try {
        await this.deps.push(userId, gained)
      } catch (err) {
        this.deps.warn('xp push failed', { sessionId: e.sessionId, userId, error: String(err) })
      }
    }
  }

  private async pay(sessionId: string, finishedAt: Date, userId: string, xp: number): Promise<XpGainedMessage | null> {
    return this.deps.db.transaction().execute(async trx => {
      await lockUser(trx, userId)
      const day = localDate(finishedAt, await userTimeZone(trx, userId))
      const amount = dungeonPayout(xp, await paidOn(trx, userId, 'dungeon', day))
      if (amount === 0) return null
      const credited = await creditXp(trx, userId, { kind: 'dungeon', sourceId: sessionId, amount, meta: { sessionId } }, finishedAt)
      if (!credited) return null
      return {
        type: 'xp.gained',
        sessionId,
        lines: [{ kind: 'dungeon', amount }],
        total: amount,
        xpBefore: credited.before,
        xpAfter: credited.after,
        levelBefore: levelOf(credited.before).level,
        levelAfter: levelOf(credited.after).level,
        ...(credited.unlocked.length > 0 && { unlocks: credited.unlocked }),
      } satisfies XpGainedMessage
    })
  }
}
