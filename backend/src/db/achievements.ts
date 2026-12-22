import { sql, type Kysely } from 'kysely'
import { gameCounts } from './counts.js'
import type { Database } from './schema.js'
import { ACHIEVEMENTS, achievement, modesOf, tierOf } from '../shared/achievements.js'

export type AchievementRow = {
  id: string
  count: number
  tier: number
  earnedAt: Date | null
  tierAt: Date | null
  seenTier: number
  showcaseSlot: number | null
}

/** Marks the game counted for the account; false when it already was. */
export async function claimGame(db: Kysely<Database>, userId: string, gameId: string): Promise<boolean> {
  const rows = await db
    .insertInto('achievement_games')
    .values({ user_id: userId, game_id: gameId })
    .onConflict(oc => oc.doNothing())
    .returning('game_id')
    .execute()
  return rows.length > 0
}

/** Adds to the counts (ids outside the catalogue are skipped); returns each achievement's tier before and after. */
export async function addCounts(
  db: Kysely<Database>,
  userId: string,
  gameId: string,
  at: Date,
  adds: Map<string, number>,
): Promise<{ id: string; count: number; before: number; after: number }[]> {
  const out = []
  for (const [id, by] of adds) {
    const def = achievement(id)
    if (!def) continue
    const row = await db
      .selectFrom('user_achievements')
      .select(['count', 'tier'])
      .where('user_id', '=', userId)
      .where('achievement_id', '=', id)
      .forUpdate()
      .executeTakeFirst()
    const before = row?.tier ?? 0
    const count = (row?.count ?? 0) + by
    const after = tierOf(def, count)
    const up = after > before
    await db
      .insertInto('user_achievements')
      .values({
        user_id: userId,
        achievement_id: id,
        count,
        tier: after,
        earned_at: up && before === 0 ? at : null,
        tier_at: up ? at : null,
        game_id: up ? gameId : null,
        showcase_slot: null,
      })
      .onConflict(oc =>
        oc.columns(['user_id', 'achievement_id']).doUpdateSet({
          count,
          tier: after,
          ...(up && { tier_at: at, game_id: gameId }),
          ...(up && before === 0 && { earned_at: at }),
        }),
      )
      .execute()
    out.push({ id, count, before, after })
  }
  return out
}

export async function listAchievements(db: Kysely<Database>, userId: string): Promise<AchievementRow[]> {
  const rows = await db.selectFrom('user_achievements').selectAll().where('user_id', '=', userId).execute()
  return rows.map(r => ({
    id: r.achievement_id,
    count: r.count,
    tier: r.tier,
    earnedAt: r.earned_at,
    tierAt: r.tier_at,
    seenTier: r.seen_tier,
    showcaseSlot: r.showcase_slot,
  }))
}

/** Replaces the showcase with `ids` in order. The caller has checked they are earned. */
export async function setShowcase(db: Kysely<Database>, userId: string, ids: string[]): Promise<void> {
  await db.transaction().execute(async trx => {
    await trx.updateTable('user_achievements').set({ showcase_slot: null }).where('user_id', '=', userId).execute()
    for (const [slot, id] of ids.entries()) {
      await trx
        .updateTable('user_achievements')
        .set({ showcase_slot: slot })
        .where('user_id', '=', userId)
        .where('achievement_id', '=', id)
        .execute()
    }
  })
}

/** The player has looked at everything earned so far. */
export async function markSeen(db: Kysely<Database>, userId: string): Promise<void> {
  await db
    .updateTable('user_achievements')
    .set({ seen_tier: sql`tier` })
    .where('user_id', '=', userId)
    .execute()
}

/**
 * Finished games of a mode that counts with an account seat not counted yet, oldest first. Per seat:
 * a game of guests and bots only is never listed, and a game one of two accounts was counted in
 * still is until the other is.
 */
export async function uncountedGameIds(db: Kysely<Database>): Promise<string[]> {
  const modes = [...new Set(ACHIEVEMENTS.flatMap(modesOf))]
  const rows = await db
    .selectFrom('game_sessions as g')
    .innerJoin('game_players as p', 'p.session_id', 'g.id')
    .select(['g.id', 'g.finished_at'])
    .distinct()
    .where('g.status', '=', 'finished')
    .where(gameCounts('g'))
    .where('g.finished_at', 'is not', null)
    .where('g.game_id', 'in', modes)
    .where('p.user_id', 'is not', null)
    .where('p.bot_level', 'is', null)
    .where(eb =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('achievement_games as a')
            .select('a.game_id')
            .whereRef('a.game_id', '=', 'g.id')
            .whereRef('a.user_id', '=', 'p.user_id'),
        ),
      ),
    )
    .orderBy('g.finished_at')
    .orderBy('g.id')
    .execute()
  return rows.map(r => r.id)
}

/** Every (account, game) already counted, for the games that still count. */
export async function countedGames(db: Kysely<Database>): Promise<{ userId: string; gameId: string }[]> {
  const rows = await db
    .selectFrom('achievement_games as a')
    .innerJoin('game_sessions as g', 'g.id', 'a.game_id')
    .select(['a.user_id', 'a.game_id'])
    .where(gameCounts('g'))
    .execute()
  return rows.map(r => ({ userId: r.user_id, gameId: r.game_id }))
}

/**
 * Sets one achievement's count to exactly `totals` (accounts left out go to 0, their row removed):
 * a recount after the rule changed, so tiers can fall. The tier looked at never exceeds the new one.
 * XP already paid stays.
 */
export async function setCounts(db: Kysely<Database>, id: string, totals: Map<string, number>): Promise<void> {
  const def = achievement(id)
  if (!def) return
  await db.transaction().execute(async trx => {
    const have = await trx.selectFrom('user_achievements').select('user_id').where('achievement_id', '=', id).forUpdate().execute()
    for (const { user_id } of have) {
      const count = totals.get(user_id) ?? 0
      if (count === 0) {
        await trx.deleteFrom('user_achievements').where('user_id', '=', user_id).where('achievement_id', '=', id).execute()
        continue
      }
      const tier = tierOf(def, count)
      await trx
        .updateTable('user_achievements')
        .set({ count, tier, seen_tier: sql`LEAST(seen_tier, ${tier})`, ...(tier === 0 && { earned_at: null, tier_at: null }) })
        .where('user_id', '=', user_id)
        .where('achievement_id', '=', id)
        .execute()
    }
    const had = new Set(have.map(r => r.user_id))
    for (const [userId, count] of totals) {
      if (had.has(userId) || count === 0) continue
      const at = new Date()
      await trx
        .insertInto('user_achievements')
        .values({
          user_id: userId,
          achievement_id: id,
          count,
          tier: tierOf(def, count),
          earned_at: at,
          tier_at: at,
          game_id: null,
          showcase_slot: null,
        })
        .execute()
    }
  })
}

/** True until `markRecounted` has run for `id`. */
export async function needsRecount(db: Kysely<Database>, id: string): Promise<boolean> {
  const row = await db.selectFrom('achievement_recounts').select('achievement_id').where('achievement_id', '=', id).executeTakeFirst()
  return !row
}

export async function markRecounted(db: Kysely<Database>, id: string): Promise<void> {
  await db
    .insertInto('achievement_recounts')
    .values({ achievement_id: id })
    .onConflict(oc => oc.doNothing())
    .execute()
}
