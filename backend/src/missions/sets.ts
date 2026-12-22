// Daily and weekly mission sets: what a finished mission game does to them, the admins' schedule
// changes (with the rules of shared/missionSets.ts) and auto-fill, one function a job can call too.
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import * as q from '../db/missionSets.js'
import { getMission, type FinishedMissionGame } from '../db/missions.js'
import { creditXp } from '../db/progression.js'
import {
  SET_DIFFICULTIES,
  autoFill,
  isSetDifficulty,
  slotId,
  slotKeys,
  slotStarted,
  tooRecent,
  validStart,
  type SlotKey,
} from '../shared/missionSets.js'
import { levelOf } from '../shared/progression.js'
import type { XpGainedMessage } from '../schema/lobby-ws.js'

type Seat = FinishedMissionGame['seats'][number]
type XpLine = XpGainedMessage['lines'][number]

/**
 * A seat of a finished mission game against the slots live for its player when the game started:
 * notes the play of the slot of the game's mission (the repeat rule leaves at most one) and, for a
 * completed run, its clear, the slot's XP and, with the period's three cleared, the set bonus. The
 * caller holds the player's XP lock. Null when the game played no slot; else the xp.gained push for
 * what it paid (null: nothing, a failed run or a slot cleared before).
 */
export async function clearSlots(
  trx: Kysely<Database>,
  game: Pick<FinishedMissionGame, 'sessionId' | 'missionId' | 'mission' | 'startedAt' | 'finishedAt'>,
  seat: Seat,
  timeZone: string | null,
): Promise<{ gained: XpGainedMessage | null } | null> {
  const live = await q.liveSlots(trx, game.startedAt, timeZone)
  const slot = live.find(s => s.missionId === game.missionId)
  if (!slot) return null
  await q.recordPlay(trx, slot, seat.userId, game.finishedAt)
  if (!seat.completed) return { gained: null }
  const rewards = (await q.getRewards(trx))[slot.period]
  const xp = slot.xp ?? rewards[slot.difficulty]
  const clear = { at: game.finishedAt, timeMs: seat.run.timeMs, darts: seat.run.darts, xp }
  if (!(await q.recordClear(trx, slot, seat.userId, game.sessionId, clear))) return { gained: null }
  const title = game.mission.name
  const lines: XpLine[] = [{ kind: 'missionSet', amount: xp, title }]
  const set = live.filter(s => s.period === slot.period)
  const cleared = await q.clearsOf(trx, seat.userId, set)
  const setKey = set.map(slotId).sort().join(',')
  // shortcut: the bonus is keyed by the game that cleared the third, so invalidating an earlier one keeps it;
  // the set's key in its meta keeps a clear made again from paying it twice
  const bonus =
    set.length === SET_DIFFICULTIES.length && set.every(s => cleared.has(slotId(s))) && !(await q.bonusPaid(trx, seat.userId, setKey))
  if (bonus) lines.push({ kind: 'missionSetBonus', amount: rewards.bonus })
  // Keyed by the game, so invalidating it takes the XP back (revokeGameXp)
  const credits = []
  for (const line of lines) {
    const meta = line.kind === 'missionSetBonus' ? { set: setKey } : { slot: slotId(slot), title }
    credits.push(
      await creditXp(trx, seat.userId, { kind: line.kind, sourceId: game.sessionId, amount: line.amount, meta }, game.finishedAt),
    )
  }
  const [first, last] = [credits[0], credits[credits.length - 1]]
  if (!first || !last) return { gained: null }
  const unlocks = credits.flatMap(c => c?.unlocked ?? [])
  return {
    gained: {
      type: 'xp.gained',
      sessionId: game.sessionId,
      lines,
      total: lines.reduce((n, l) => n + l.amount, 0),
      xpBefore: first.before,
      xpAfter: last.after,
      levelBefore: levelOf(first.before).level,
      levelAfter: levelOf(last.after).level,
      ...(unlocks.length > 0 && { unlocks }),
    },
  }
}

// ---- Admin schedule --------------------------------------------------------------------------

export type ScheduleProblem = 'not a start' | 'started' | 'not in pool' | 'difficulty' | 'too recent'

/** Why `missionId` can't go into slot `k` now (null: it can); `except` are slots being rewritten together. */
async function problemOf(
  trx: Kysely<Database>,
  k: SlotKey,
  missionId: string,
  now: Date,
  except: SlotKey[],
): Promise<ScheduleProblem | null> {
  if (!validStart(k.period, k.startsOn)) return 'not a start'
  if (slotStarted(k.startsOn, now)) return 'started'
  const m = await getMission(trx, missionId)
  if (!m || !q.inPool(m)) return 'not in pool'
  if (m.mission.difficulty !== k.difficulty) return 'difficulty'
  if (tooRecent(k.startsOn, (await q.slotDates(trx, [missionId], [k, ...except])).get(missionId) ?? [])) return 'too recent'
  return null
}

/** Puts a mission into a slot that hasn't gone live yet. */
export function assignSlot(db: Kysely<Database>, adminId: string, k: SlotKey, c: q.SlotChange, now = new Date()) {
  return db.transaction().execute(async trx => {
    await q.lockSchedule(trx)
    const problem = await problemOf(trx, k, c.missionId, now, [])
    if (problem) return problem
    await q.setSlot(trx, adminId, k, c)
    return null
  })
}

/** Empties a slot that hasn't gone live yet. */
export function clearSlot(db: Kysely<Database>, adminId: string, k: SlotKey, now = new Date()) {
  return db.transaction().execute(async trx => {
    if (slotStarted(k.startsOn, now)) return 'started' as const
    await q.removeSlot(trx, adminId, k)
    return null
  })
}

/** Swaps two slots' missions (one may be empty), neither live yet; each keeps its own XP and start. */
export function swapSlots(db: Kysely<Database>, adminId: string, a: SlotKey, b: SlotKey, now = new Date()) {
  return db.transaction().execute(async trx => {
    await q.lockSchedule(trx)
    const [sa, sb] = [await q.getSlot(trx, a), await q.getSlot(trx, b)]
    const moves: [SlotKey, q.SlotRow | null, q.SlotRow | null][] = [
      [a, sa, sb],
      [b, sb, sa],
    ]
    for (const [to, , from] of moves) {
      if (slotStarted(to.startsOn, now)) return 'started' as const
      const problem = from?.missionId ? await problemOf(trx, to, from.missionId, now, [a, b]) : null
      if (problem) return problem
    }
    for (const [to, own, from] of moves)
      if (from?.missionId)
        await q.setSlot(
          trx,
          adminId,
          to,
          { missionId: from.missionId, xp: own?.xp ?? null, liveAt: own?.liveAt ?? 'local' },
          'missions.slot.swap',
        )
      else if (own) await q.removeSlot(trx, adminId, to)
    return null
  })
}

/**
 * Fills the empty slots from `from` to `to` that haven't gone live yet with missions of the pool
 * (shared autoFill: the slot's difficulty, the repeat rule, the most played first). Returns the
 * slots it filled. Kept on its own so a nightly job can call it as well as the admin page.
 */
export function autoFillSlots(db: Kysely<Database>, adminId: string, from: string, to: string, now = new Date()): Promise<SlotKey[]> {
  return db.transaction().execute(async trx => {
    await q.lockSchedule(trx)
    const filled = new Set((await q.slotsBetween(trx, from, to)).filter(s => s.missionId).map(slotId))
    const empty = slotKeys(from, to).filter(k => !filled.has(slotId(k)) && !slotStarted(k.startsOn, now))
    const entries = (await q.pool(trx)).filter(p => isSetDifficulty(p.difficulty))
    const ids = entries.map(p => p.id)
    const [dates, stats] = [await q.slotDates(trx, ids), await q.missionStats(trx, ids)]
    const pool = entries.map(p => ({ ...p, plays: stats.get(p.id)?.games ?? 0, dates: dates.get(p.id) ?? [] }))
    const picks = autoFill(empty, pool)
    for (const p of picks)
      await q.setSlot(trx, adminId, p.key, { missionId: p.missionId, xp: null, liveAt: 'local' }, 'missions.slot.autofill')
    return picks.map(p => p.key)
  })
}
