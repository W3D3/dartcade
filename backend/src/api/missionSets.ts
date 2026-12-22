// Daily and weekly mission sets (schema/api-v1.yaml): the player's sets behind missions.sets.enabled,
// and the admins' schedule (canvas Admin-Missions). The rules are shared/missionSets.ts, the writes
// missions/sets.ts. Every route is behind missions.enabled, as the rest of missions (viewerOf).
import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { requireAdmin } from '../auth/admin.js'
import { requireAuth } from '../auth/middleware.js'
import { cardsOf, type MissionCard, type MissionViewer } from '../db/missions.js'
import * as q from '../db/missionSets.js'
import { userTimeZone } from '../db/progression.js'
import { assignSlot, autoFillSlots, clearSlot, swapSlots, type ScheduleProblem } from '../missions/sets.js'
import {
  SET_DIFFICULTIES,
  clearStreak,
  isSetDifficulty,
  slotEndsAt,
  slotId,
  slotStartAt,
  slotStarted,
  type SlotKey,
} from '../shared/missionSets.js'
import { daysBetween, localDate, type Period } from '../shared/progression.js'
import { ApiError } from './errors.js'
import { requireFlag } from './flagGate.js'
import { toCard, viewerOf } from './missions.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

type Opts = FastifyPluginOptions & { db: Kysely<Database> }

/** The admin page asks for a week or a month (with its edges): more is a mistake. */
const MAX_RANGE_DAYS = 62

const scheduled = (problem: ScheduleProblem | null) => {
  if (problem) throw new ApiError(409, { error: problem })
}

function range(from: string, to: string): void {
  const days = daysBetween(from, to)
  if (days < 0 || days > MAX_RANGE_DAYS)
    throw new ApiError(400, {
      error: 'invalid request',
      details: [{ path: 'query/to', message: `must be 0 to ${MAX_RANGE_DAYS} days after from` }],
    })
}

async function cardMap(db: Kysely<Database>, v: MissionViewer, ids: string[]): Promise<Map<string, MissionCard>> {
  return new Map((await cardsOf(db, v, [...new Set(ids)])).map(c => [c.id, c]))
}

export function missionSetsApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db } = opts
  const admin = { preValidation: [requireAuth, requireAdmin] }

  app.get<Route<'getMissionSets'>>('/api/missions/sets', { preValidation: requireAuth, schema: fromSpec('getMissionSets') }, async req => {
    const v = await viewerOf(db, req.userId)
    await requireFlag(db, 'missions.sets.enabled', v.id)
    const now = new Date()
    const timeZone = await userTimeZone(db, v.id)
    const live = (await q.liveSlots(db, now, timeZone)).filter(s => s.missionId !== null)
    const [cards, rewards, clears, clearDays] = await Promise.all([
      cardMap(
        db,
        v,
        live.flatMap(s => s.missionId ?? []),
      ),
      q.getRewards(db),
      q.clearsOf(db, v.id, live),
      q.dailyClearDates(db, v.id),
    ])
    const setOf = (period: Period) => {
      const slots = SET_DIFFICULTIES.flatMap(difficulty => {
        const s = live.find(x => x.period === period && x.difficulty === difficulty)
        const card = s?.missionId ? cards.get(s.missionId) : undefined
        // A slot shows to players only while its mission is in the pool
        if (!s || !card || !q.inPool(card)) return []
        const clear = clears.get(slotId(s))
        return [
          {
            slot: s,
            view: {
              difficulty,
              startsOn: s.startsOn,
              xp: s.xp ?? rewards[period][difficulty],
              mission: toCard(card, v),
              clear: clear ? { at: clear.at.toISOString(), timeMs: clear.timeMs, darts: clear.darts, xp: clear.xp } : null,
            },
          },
        ]
      })
      const first = slots.at(0)?.slot
      const liveAt = first?.liveAt ?? 'local'
      return {
        period,
        endsAt: slotEndsAt(period, liveAt, first?.startsOn ?? slotStartAt(period, liveAt, now, timeZone), timeZone).toISOString(),
        bonus: rewards[period].bonus,
        bonusEarned: slots.length === SET_DIFFICULTIES.length && slots.every(s => s.view.clear !== null),
        slots: slots.map(s => s.view),
      }
    }
    return { daily: setOf('daily'), weekly: setOf('weekly'), streak: clearStreak(clearDays, localDate(now, timeZone)) }
  })

  app.get<Route<'getAdminMissionSets'>>('/api/admin/mission-sets', { ...admin, schema: fromSpec('getAdminMissionSets') }, async req => {
    const v = await viewerOf(db, req.userId)
    const { from, to } = req.query
    range(from, to)
    const now = new Date()
    const slots = await q.slotsBetween(db, from, to)
    const [cards, results, rewards] = await Promise.all([
      cardMap(
        db,
        v,
        slots.flatMap(s => s.missionId ?? []),
      ),
      q.slotResults(db, from, to),
      q.getRewards(db),
    ])
    return {
      today: localDate(now, 'UTC'),
      rewards,
      slots: slots.map(s => {
        const card = s.missionId ? cards.get(s.missionId) : undefined
        const r = results.get(slotId(s))
        return {
          period: s.period,
          difficulty: s.difficulty,
          startsOn: s.startsOn,
          liveAt: s.liveAt,
          xp: s.xp,
          mission: card ? { id: card.id, mission: card.mission } : null,
          started: slotStarted(s.startsOn, now),
          players: r?.players ?? 0,
          clears: r?.clears ?? 0,
          avgTimeMs: r?.avgTimeMs ?? null,
        }
      }),
    }
  })

  const keyOf = (p: { period: Period; difficulty: SlotKey['difficulty']; startsOn: string }): SlotKey => ({
    period: p.period,
    difficulty: p.difficulty,
    startsOn: p.startsOn,
  })

  app.put<Route<'setMissionSlot'>>(
    '/api/admin/mission-sets/slots/:period/:difficulty/:startsOn',
    { ...admin, schema: fromSpec('setMissionSlot') },
    async (req, reply) => {
      await viewerOf(db, req.userId)
      scheduled(await assignSlot(db, req.userId, keyOf(req.params), req.body))
      return reply.code(204).send()
    },
  )

  app.delete<Route<'removeMissionSlot'>>(
    '/api/admin/mission-sets/slots/:period/:difficulty/:startsOn',
    { ...admin, schema: fromSpec('removeMissionSlot') },
    async (req, reply) => {
      await viewerOf(db, req.userId)
      scheduled(await clearSlot(db, req.userId, keyOf(req.params)))
      return reply.code(204).send()
    },
  )

  app.post<Route<'swapMissionSlots'>>(
    '/api/admin/mission-sets/swap',
    { ...admin, schema: fromSpec('swapMissionSlots') },
    async (req, reply) => {
      await viewerOf(db, req.userId)
      scheduled(await swapSlots(db, req.userId, keyOf(req.body.a), keyOf(req.body.b)))
      return reply.code(204).send()
    },
  )

  app.post<Route<'autoFillMissionSlots'>>(
    '/api/admin/mission-sets/auto-fill',
    { ...admin, schema: fromSpec('autoFillMissionSlots') },
    async req => {
      await viewerOf(db, req.userId)
      range(req.body.from, req.body.to)
      return { filled: await autoFillSlots(db, req.userId, req.body.from, req.body.to) }
    },
  )

  app.put<Route<'setMissionSetRewards'>>(
    '/api/admin/mission-sets/rewards',
    { ...admin, schema: fromSpec('setMissionSetRewards') },
    async (req, reply) => {
      await viewerOf(db, req.userId)
      await q.setRewards(db, req.userId, req.body)
      return reply.code(204).send()
    },
  )

  app.get<Route<'getMissionPool'>>('/api/admin/mission-sets/pool', { ...admin, schema: fromSpec('getMissionPool') }, async req => {
    const v = await viewerOf(db, req.userId)
    const ids = (await q.pool(db)).filter(p => isSetDifficulty(p.difficulty)).map(p => p.id)
    const [cards, stats, dates] = await Promise.all([cardsOf(db, v, ids), q.missionStats(db, ids), q.slotDates(db, ids)])
    return {
      missions: cards.map(c => {
        const s = stats.get(c.id)
        return {
          card: toCard(c, v),
          games: s?.games ?? 0,
          clearRate: s?.clearRate ?? null,
          avgTimeMs: s?.avgTimeMs ?? null,
          dates: [...(dates.get(c.id) ?? [])].sort(),
        }
      }),
    }
  })

  app.get<Route<'getMissionSetAudit'>>('/api/admin/mission-sets/audit', { ...admin, schema: fromSpec('getMissionSetAudit') }, async req => {
    await viewerOf(db, req.userId)
    const entries = await q.scheduleAudit(db)
    return {
      entries: entries.map(e => ({ at: e.at.toISOString(), admin: e.adminName, action: e.action, target: e.target, detail: e.detail })),
    }
  })

  done()
}
