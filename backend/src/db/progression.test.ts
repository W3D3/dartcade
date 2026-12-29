import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from './schema.js'
import { openTestSchema } from './testSchema.js'
import {
  addXp,
  getProgress,
  grantXp,
  hasPerk,
  insertAwards,
  revokeGameXp,
  seasonAt,
  unlockedPerks,
  unlockedPictures,
} from './progression.js'
import { FREE_PERKS, trackPerks, xpForLevel } from '../shared/progression.js'
import { insertUsers } from '../test/fixtures.js'

describe.skipIf(!process.env.TEST_DATABASE_URL)('unlocked perks', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('progression_db_test'))
    await insertUsers(db, [
      { id: 'vet', name: 'Vet' },
      { id: 'new', name: 'New' },
    ])
    // Level 30 with a 30-day best streak, unlocked under the old catalogue: rows for retired perks only
    await db.insertInto('user_progress').values({ user_id: 'vet', streak_best: 30 }).execute()
    await db
      .insertInto('season_progress')
      .values({ user_id: 'vet', season_id: 1, xp: xpForLevel(30), level: 30 })
      .execute()
    await db
      .insertInto('user_unlocks')
      .values([
        { user_id: 'vet', perk_id: 'title.finisher', source: 'level' },
        { user_id: 'vet', perk_id: 'picture.star', source: 'level' },
        { user_id: 'vet', perk_id: 'colors.oche-red', source: 'event' },
      ])
      .execute()
  })
  afterAll(async () => {
    await close()
  })

  it("holds every perk a player's level and best streak reach, even ones added after they got there", async () => {
    const held = await unlockedPerks(db, 'vet')
    for (const p of trackPerks('season-1', 30)) expect(held, p.id).toContain(p.id)
    expect(held).toEqual(
      expect.arrayContaining(['frame.gold', 'celebration.confetti', 'banner.gold', 'colors.gold-leaf', 'colors.oche-red']),
    )
    expect(held).not.toContain('frame.platinum')
    expect(await hasPerk(db, 'vet', 'frame.gold')).toBe(true)
    // origami (8) … circuit (30) and the basics came to the catalogue after: held at once, with no row
    expect(await unlockedPictures(db, 'vet')).toEqual([
      'classic',
      'white',
      'red',
      'sky',
      'amber',
      'pink',
      'violet',
      'mint',
      'paper',
      'chalk',
      'arcade',
      'origami',
      'bronze',
      'patch',
      'blueprint',
      'peppermint',
      'graffiti',
      'chrome',
      'topo',
      'circuit',
      'hot-streak',
    ])
  })

  it('ignores retired perk ids', async () => {
    const held = await unlockedPerks(db, 'vet')
    expect(held).not.toContain('title.finisher')
    expect(held).not.toContain('picture.star')
  })

  it('gives a player with no progress the level 1 perks', async () => {
    expect(await unlockedPerks(db, 'new')).toEqual(FREE_PERKS.map(p => p.id))
    expect(await hasPerk(db, 'new', 'frame.bronze')).toBe(false)
  })
})

describe.skipIf(!process.env.TEST_DATABASE_URL)('grantXp', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('progression_grant_test'))
    await insertUsers(db, [
      { id: 'admin', name: 'Admin', emailVerified: true, role: 'admin' },
      { id: 'p', name: 'P' },
    ])
  })
  afterAll(async () => {
    await close()
  })

  it('writes a ledger row, the total and level, the unlocks and an audit row; a revoked game keeps it', async () => {
    // XP from a game first, so the revoke below has something else to take back
    await db
      .insertInto('xp_ledger')
      .values({ user_id: 'p', kind: 'game', source_type: 'game', source_id: 'g1', amount: 50, local_date: '2026-10-01', season_id: 1 })
      .execute()
    await db.insertInto('season_progress').values({ user_id: 'p', season_id: 1, xp: 50, level: 1 }).execute()

    const amount = xpForLevel(10) - 50
    const result = await grantXp(db, 'admin', 'p', amount)
    expect(result).toEqual({ xp: xpForLevel(10), level: 10, unlocked: expect.any(Array) })
    if (result === 'not-found') return
    const free = new Set(FREE_PERKS.map(p => p.id))
    const levelTen = trackPerks('season-1', 10)
      .map(p => p.id)
      .filter(id => !free.has(id))
    expect(levelTen.length).toBeGreaterThan(0)
    expect(result.unlocked).toEqual(expect.arrayContaining(levelTen))

    const ledger = await db.selectFrom('xp_ledger').select(['kind', 'source_type', 'amount', 'meta']).where('kind', '=', 'admin').execute()
    expect(ledger).toEqual([{ kind: 'admin', source_type: 'admin', amount, meta: { adminId: 'admin' } }])
    const rows = await db.selectFrom('user_unlocks').select('perk_id').where('user_id', '=', 'p').execute()
    expect(rows.map(r => r.perk_id).sort()).toEqual([...result.unlocked].sort())
    const audit = await db.selectFrom('admin_audit').select(['admin_user_id', 'action', 'target', 'detail']).execute()
    expect(audit).toEqual([
      {
        admin_user_id: 'admin',
        action: 'user.grantXp',
        target: 'p',
        detail: { amount, before: 50, after: xpForLevel(10), unlocked: result.unlocked },
      },
    ])

    await db.transaction().execute(trx => revokeGameXp(trx, 'g1'))
    const progress = await db.selectFrom('season_progress').select(['xp', 'level']).where('user_id', '=', 'p').executeTakeFirstOrThrow()
    expect(progress).toEqual({ xp: amount, level: 9 })
  })

  it('says not-found for an unknown account', async () => {
    expect(await grantXp(db, 'admin', 'ghost', 10)).toBe('not-found')
  })
})

describe.skipIf(!process.env.TEST_DATABASE_URL)('seasons', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  const s1 = new Date('2026-12-01T12:00:00Z')
  const s2Start = new Date('2027-04-01T00:00:00Z')
  const s2 = new Date('2027-04-02T12:00:00Z')
  const pay = (userId: string, sourceId: string, amount: number, at: Date) =>
    db.transaction().execute(async trx => {
      await insertAwards(trx, userId, sourceId, '2026-12-01', [{ kind: 'game', sourceType: 'game', amount, meta: {} }], at)
      return addXp(trx, userId, amount, at)
    })

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('progression_seasons_test'))
    await insertUsers(db, [{ id: 'p', name: 'P' }])
    await db
      .insertInto('seasons')
      .values({ id: 2, name: 'Second', track: 'season-1', starts_at: s2Start, ends_at: new Date('2027-09-30T23:59:59Z') })
      .execute()
  })
  afterAll(async () => {
    await close()
  })

  it('counts an instant for the latest season started by then, and anything before the first for the first', async () => {
    expect((await seasonAt(db, new Date('2020-01-01T00:00:00Z'))).id).toBe(1)
    expect((await seasonAt(db, s1)).id).toBe(1)
    expect((await seasonAt(db, new Date(s2Start.getTime() - 1))).id).toBe(1)
    expect((await seasonAt(db, s2Start)).id).toBe(2)
    expect((await seasonAt(db, s2)).id).toBe(2)
  })

  it('pays each season apart: the new one starts at 0, the old level and its rewards stay', async () => {
    expect(await pay('p', 'g1', xpForLevel(20), s1)).toEqual({ before: 0, after: xpForLevel(20), track: 'season-1' })
    expect(await pay('p', 'g2', 40, s2)).toEqual({ before: 0, after: 40, track: 'season-1' })
    const ledger = await db.selectFrom('xp_ledger').select(['source_id', 'season_id']).where('user_id', '=', 'p').orderBy('id').execute()
    expect(ledger).toEqual([
      { source_id: 'g1', season_id: 1 },
      { source_id: 'g2', season_id: 2 },
    ])
    const seasons = await db
      .selectFrom('season_progress')
      .select(['season_id', 'xp', 'level'])
      .where('user_id', '=', 'p')
      .orderBy('season_id')
      .execute()
    expect(seasons).toEqual([
      { season_id: 1, xp: xpForLevel(20), level: 20 },
      { season_id: 2, xp: 40, level: 1 },
    ])
    const held = await unlockedPerks(db, 'p')
    for (const perk of trackPerks('season-1', 20)) expect(held, perk.id).toContain(perk.id)
  })

  it('takes a revoked game back from the season it paid, leaving the others', async () => {
    await db.transaction().execute(trx => revokeGameXp(trx, 'g2'))
    const seasons = await db
      .selectFrom('season_progress')
      .select(['season_id', 'xp'])
      .where('user_id', '=', 'p')
      .orderBy('season_id')
      .execute()
    expect(seasons).toEqual([
      { season_id: 1, xp: xpForLevel(20) },
      { season_id: 2, xp: 0 },
    ])
  })

  it("reads the account's progress in the season running now", async () => {
    // Season 2 starts in April 2027 in this test, after today
    expect(await getProgress(db, 'p')).toEqual({
      xp: xpForLevel(20),
      season: {
        id: 1,
        name: 'Opening season',
        track: 'season-1',
        startsAt: new Date('2026-09-30T22:00:00Z'),
        endsAt: new Date('2027-03-31T21:59:59Z'),
      },
    })
  })
})
