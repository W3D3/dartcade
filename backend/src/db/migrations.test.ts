import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { sql, type Kysely } from 'kysely'
import { createDb, takeInstanceLock } from './index.js'
import { runMigrations } from './queries.js'
import type { Database } from './schema.js'

const url = process.env.TEST_DATABASE_URL ?? ''
const SCHEMA = 'mig_006_test'

describe.skipIf(!process.env.TEST_DATABASE_URL)('006_game_history migration', () => {
  let admin: Kysely<Database>
  let db: Kysely<Database>

  beforeAll(async () => {
    admin = createDb(url)
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`).execute(admin)
    await sql.raw(`CREATE SCHEMA ${SCHEMA}`).execute(admin)
    db = createDb(`${url}${url.includes('?') ? '&' : '?'}options=-c%20search_path%3D${SCHEMA}`)
    await runMigrations(db, { until: '005_session_owner.sql' })
    await sql`INSERT INTO "user" (id, name, email) VALUES ('u1', 'Christoph', 'c@example.com')`.execute(db)
    await sql`INSERT INTO game_sessions (id, game_id, config, players, status, owner_user_id)
      VALUES ('old-finished', 'x01', '{}', '[{"name":"Christoph"},{"name":"Guest"}]', 'finished', 'u1'),
             ('old-active', 'atc', '{}', '[{"name":"Christoph"}]', 'active', 'u1')`.execute(db)
    await runMigrations(db)
  })

  afterAll(async () => {
    await db.destroy()
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`).execute(admin)
    await admin.destroy()
  })

  it('moves players into seats, the creator holding seat 0', async () => {
    const seats = await db.selectFrom('game_players').selectAll().where('session_id', '=', 'old-finished').orderBy('seat').execute()
    expect(seats.map(s => [s.seat, s.name, s.user_id, s.placement])).toEqual([
      [0, 'Christoph', 'u1', null],
      [1, 'Guest', null, null],
    ])
  })

  it('aborts games that were running', async () => {
    const row = await db.selectFrom('game_sessions').selectAll().where('id', '=', 'old-active').executeTakeFirstOrThrow()
    expect(row.status).toBe('aborted')
    expect(row.finished_at).toBeInstanceOf(Date)
  })

  it('keeps finished games finished, without placements', async () => {
    const row = await db.selectFrom('game_sessions').selectAll().where('id', '=', 'old-finished').executeTakeFirstOrThrow()
    expect(row.status).toBe('finished')
    expect(row.visibility).toBe('private')
  })
})

describe.skipIf(!process.env.TEST_DATABASE_URL)('013_unique_names migration', () => {
  const SCHEMA_013 = 'mig_013_test'
  let admin: Kysely<Database>
  let db: Kysely<Database>

  beforeAll(async () => {
    admin = createDb(url)
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_013} CASCADE`).execute(admin)
    await sql.raw(`CREATE SCHEMA ${SCHEMA_013}`).execute(admin)
    db = createDb(`${url}${url.includes('?') ? '&' : '?'}options=-c%20search_path%3D${SCHEMA_013}`)
    await runMigrations(db, { until: '012_voice_packs.sql' })
    await sql`INSERT INTO "user" (id, name, email, "createdAt") VALUES
      ('u1', 'Luke', 'u1@x', '2026-01-01'), ('u2', 'luke', 'u2@x', '2026-02-01'), ('u3', 'LUKE', 'u3@x', '2026-03-01'),
      ('u4', 'Phil Taylor', 'u4@x', '2026-01-01'), ('u5', 'x', 'u5@x', '2026-01-01'), ('u6', 'sam.180', 'u6@x', '2026-01-01')`.execute(db)
    await runMigrations(db)
  })

  afterAll(async () => {
    await db.destroy()
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_013} CASCADE`).execute(admin)
    await admin.destroy()
  })

  const flagged = async () =>
    (await db.selectFrom('user').select(['id', 'name_needs_change']).orderBy('id').execute())
      .filter(u => u.name_needs_change)
      .map(u => u.id)

  it('flags all but the oldest of each case-insensitive group, and names that break the rules', async () => {
    expect(await flagged()).toEqual(['u2', 'u3', 'u4', 'u5'])
  })

  it('keeps names unique ignoring case from now on, flagged names aside', async () => {
    await expect(sql`INSERT INTO "user" (id, name, email) VALUES ('u7', 'SAM.180', 'u7@x')`.execute(db)).rejects.toMatchObject({
      code: '23505',
    })
    await sql`INSERT INTO "user" (id, name, email, name_needs_change) VALUES ('u8', 'Luke', 'u8@x', true)`.execute(db)
  })
})

describe.skipIf(!process.env.TEST_DATABASE_URL)('028_email_verification migration', () => {
  const SCHEMA_028 = 'mig_028_test'
  let admin: Kysely<Database>
  let db: Kysely<Database>

  beforeAll(async () => {
    admin = createDb(url)
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_028} CASCADE`).execute(admin)
    await sql.raw(`CREATE SCHEMA ${SCHEMA_028}`).execute(admin)
    db = createDb(`${url}${url.includes('?') ? '&' : '?'}options=-c%20search_path%3D${SCHEMA_028}`)
    await runMigrations(db, { until: '027_wled_lights.sql' })
    await sql`INSERT INTO "user" (id, name, email, "emailVerified") VALUES ('u1', 'Luke', 'u1@x', false)`.execute(db)
    await runMigrations(db)
  })

  afterAll(async () => {
    await db.destroy()
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_028} CASCADE`).execute(admin)
    await admin.destroy()
  })

  it('counts accounts from before verification as verified, with no terms acceptance recorded', async () => {
    const row = await db.selectFrom('user').select(['emailVerified', 'terms_accepted_at']).where('id', '=', 'u1').executeTakeFirstOrThrow()
    expect(row.emailVerified).toBe(true)
    expect(row.terms_accepted_at).toBeNull()
  })
})

describe.skipIf(!process.env.TEST_DATABASE_URL)('035_retired_avatar_presets migration', () => {
  const SCHEMA_035 = 'mig_035_test'
  let admin: Kysely<Database>
  let db: Kysely<Database>

  beforeAll(async () => {
    admin = createDb(url)
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_035} CASCADE`).execute(admin)
    await sql.raw(`CREATE SCHEMA ${SCHEMA_035}`).execute(admin)
    db = createDb(`${url}${url.includes('?') ? '&' : '?'}options=-c%20search_path%3D${SCHEMA_035}`)
    await runMigrations(db, { until: '034_user_unlocks.sql' })
    await sql`INSERT INTO "user" (id, name, email, avatar_preset, avatar_color, avatar_fg_color) VALUES
      ('u1', 'Star', 'u1@x', 'star', '#2d6cdf', '#ffffff'), ('u2', 'Crown', 'u2@x', 'crown', '#c0392b', '#000000'),
      ('u3', 'Dart', 'u3@x', 'dart', '#3a8f4a', '#ffffff')`.execute(db)
    await runMigrations(db, { until: '035_retired_avatar_presets.sql' })
  })

  afterAll(async () => {
    await db.destroy()
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_035} CASCADE`).execute(admin)
    await admin.destroy()
  })

  it('puts wearers of a retired picture back on the mark, keeping their colours', async () => {
    // The colour columns are gone from 038 on, so not in the typed schema
    const { rows } = await sql<{
      id: string
      avatar_preset: string
      avatar_color: string
      avatar_fg_color: string
    }>`SELECT id, avatar_preset, avatar_color, avatar_fg_color FROM "user" ORDER BY id`.execute(db)
    expect(rows.map(r => [r.id, r.avatar_preset, r.avatar_color, r.avatar_fg_color])).toEqual([
      ['u1', 'logo', '#2d6cdf', '#ffffff'],
      ['u2', 'logo', '#c0392b', '#000000'],
      ['u3', 'dart', '#3a8f4a', '#ffffff'],
    ])
  })
})

describe.skipIf(!process.env.TEST_DATABASE_URL)('038_avatar_finishes migration', () => {
  const SCHEMA_038 = 'mig_038_test'
  let admin: Kysely<Database>
  let db: Kysely<Database>

  beforeAll(async () => {
    admin = createDb(url)
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_038} CASCADE`).execute(admin)
    await sql.raw(`CREATE SCHEMA ${SCHEMA_038}`).execute(admin)
    db = createDb(`${url}${url.includes('?') ? '&' : '?'}options=-c%20search_path%3D${SCHEMA_038}`)
    await runMigrations(db, { until: '037_bridge_install_tokens.sql' })
    await sql`INSERT INTO "user" (id, name, email, avatar_kind, avatar_preset) VALUES
      ('u1', 'Flame', 'u1@x', 'preset', 'flame'), ('u2', 'Logo', 'u2@x', 'preset', 'logo'),
      ('u3', 'Odd', 'u3@x', 'preset', 'target'), ('u4', 'Initials', 'u4@x', 'none', NULL)`.execute(db)
    await sql`INSERT INTO user_unlocks (user_id, perk_id, source) VALUES
      ('u1', 'picture.flame', 'streak'), ('u1', 'picture.dart', 'level'), ('u1', 'title.chalker', 'level'),
      ('u2', 'picture.shield', 'event'), ('u2', 'picture.crystal', 'event')`.execute(db)
    await runMigrations(db)
  })

  afterAll(async () => {
    await db.destroy()
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_038} CASCADE`).execute(admin)
    await admin.destroy()
  })

  it('puts each old picture on both layers as its finish', async () => {
    const rows = await db.selectFrom('user').select(['id', 'avatar_kind', 'avatar_preset', 'avatar_background']).orderBy('id').execute()
    expect(rows.map(r => [r.id, r.avatar_kind, r.avatar_preset, r.avatar_background])).toEqual([
      ['u1', 'preset', 'hot-streak', 'hot-streak'],
      ['u2', 'preset', 'classic', 'classic'],
      ['u3', 'preset', 'classic', 'classic'],
      ['u4', 'none', null, null],
    ])
  })

  it('renames the picture rewards, keeping one row where the new id was already held', async () => {
    const rows = await db.selectFrom('user_unlocks').select(['user_id', 'perk_id']).orderBy('user_id').orderBy('perk_id').execute()
    expect(rows.map(r => [r.user_id, r.perk_id])).toEqual([
      ['u1', 'picture.chalk'],
      ['u1', 'picture.hot-streak'],
      ['u1', 'title.chalker'],
      ['u2', 'picture.crystal'],
    ])
  })

  it('starts new accounts on classic on classic', async () => {
    await sql`INSERT INTO "user" (id, name, email) VALUES ('u5', 'New', 'u5@x')`.execute(db)
    const row = await db.selectFrom('user').select(['avatar_preset', 'avatar_background']).where('id', '=', 'u5').executeTakeFirstOrThrow()
    expect(row).toEqual({ avatar_preset: 'classic', avatar_background: 'classic' })
  })
})

describe.skipIf(!process.env.TEST_DATABASE_URL)('two backends on one database', () => {
  const SCHEMA_LOCK = 'mig_lock_test'
  const schemaUrl = `${url}${url.includes('?') ? '&' : '?'}options=-c%20search_path%3D${SCHEMA_LOCK}`
  let admin: Kysely<Database>

  beforeAll(async () => {
    admin = createDb(url)
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_LOCK} CASCADE`).execute(admin)
    await sql.raw(`CREATE SCHEMA ${SCHEMA_LOCK}`).execute(admin)
  })

  afterAll(async () => {
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_LOCK} CASCADE`).execute(admin)
    await admin.destroy()
  })

  it('run the migrations one after the other when they boot together', async () => {
    const a = createDb(schemaUrl)
    const b = createDb(schemaUrl)
    try {
      await Promise.all([runMigrations(a), runMigrations(b)])
    } finally {
      await Promise.all([a.destroy(), b.destroy()])
    }
  })

  it('lets only one hold the instance lock, until it stops', async () => {
    const first = await takeInstanceLock(schemaUrl)
    expect(first).not.toBeNull()
    expect(await takeInstanceLock(schemaUrl)).toBeNull()
    await first?.end()
    const next = await takeInstanceLock(schemaUrl)
    expect(next).not.toBeNull()
    await next?.end()
  })
})

describe.skipIf(!process.env.TEST_DATABASE_URL)('070_light_calibration_started migration', () => {
  const SCHEMA_070 = 'mig_070_test'
  let admin: Kysely<Database>
  let db: Kysely<Database>

  beforeAll(async () => {
    admin = createDb(url)
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_070} CASCADE`).execute(admin)
    await sql.raw(`CREATE SCHEMA ${SCHEMA_070}`).execute(admin)
    db = createDb(`${url}${url.includes('?') ? '&' : '?'}options=-c%20search_path%3D${SCHEMA_070}`)
    await runMigrations(db, { until: '069_tournament_avg_limit.sql' })
    await sql`INSERT INTO "user" (id, name, email) VALUES ('u1', 'Christoph', 'c@example.com')`.execute(db)
    const rules = JSON.stringify([
      { when: { trigger: 'turn', seats: 'mine' }, type: 'scene', enabled: true },
      { when: { trigger: 'calibration.started', seats: 'any' }, type: 'scene', enabled: true },
    ])
    await sql`INSERT INTO light_profiles (id, owner_user_id, name, seat_colors, rules)
      VALUES ('p1', 'u1', 'Mine', '[]', ${rules}::jsonb),
             ('p2', 'u1', 'Only old', '[]', ${JSON.stringify([JSON.parse(rules)[1]])}::jsonb)`.execute(db)
    await sql`INSERT INTO boards (id, owner_user_id, name, token_hash, light_effect_overrides)
      VALUES ('b1', 'u1', 'b1', 'h1', '{"calibration.started|any||": false, "turn|mine||": false}'::jsonb)`.execute(db)
    // Only as far as 070: 105 changes the overrides' shape again (its own test below)
    await runMigrations(db, { until: '070_light_calibration_started.sql' })
  })

  afterAll(async () => {
    await db.destroy()
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_070} CASCADE`).execute(admin)
    await admin.destroy()
  })

  it('drops the calibration.started effect from a profile and keeps the others', async () => {
    const rows = await db.selectFrom('light_profiles').select(['id', 'rules']).orderBy('id').execute()
    expect(rows.map(r => [r.id, r.rules.map(x => x.when.trigger)])).toEqual([
      ['p1', ['turn']],
      ['p2', []],
    ])
  })

  it("drops the effect's override from a board and keeps the others", async () => {
    const board = await db.selectFrom('boards').select('light_effect_overrides').where('id', '=', 'b1').executeTakeFirstOrThrow()
    expect(board.light_effect_overrides).toEqual({ 'turn|mine||': false })
  })
})

describe.skipIf(!process.env.TEST_DATABASE_URL)('105_light_board_reset migration', () => {
  const SCHEMA_105 = 'mig_105_test'
  let admin: Kysely<Database>
  let db: Kysely<Database>

  beforeAll(async () => {
    admin = createDb(url)
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_105} CASCADE`).execute(admin)
    await sql.raw(`CREATE SCHEMA ${SCHEMA_105}`).execute(admin)
    db = createDb(`${url}${url.includes('?') ? '&' : '?'}options=-c%20search_path%3D${SCHEMA_105}`)
    await runMigrations(db, { until: '103_x01_legs.sql' })
    await sql`INSERT INTO "user" (id, name, email) VALUES ('u1', 'Christoph', 'c@example.com')`.execute(db)
    await sql`INSERT INTO boards (id, owner_user_id, name, token_hash, light_effect_overrides)
      VALUES ('b1', 'u1', 'b1', 'h1', '{"turn|other||": false, "lobby|any||": true}'::jsonb),
             ('b2', 'u1', 'b2', 'h2', NULL)`.execute(db)
    await runMigrations(db)
  })

  afterAll(async () => {
    await db.destroy()
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_105} CASCADE`).execute(admin)
    await admin.destroy()
  })

  it('turns each switched effect into an object, leaves a board with none alone and resets after lights by default', async () => {
    const boards = await db.selectFrom('boards').select(['id', 'light_effect_overrides', 'light_reset']).orderBy('id').execute()
    expect(boards).toEqual([
      { id: 'b1', light_effect_overrides: { 'turn|other||': { enabled: false }, 'lobby|any||': { enabled: true } }, light_reset: true },
      { id: 'b2', light_effect_overrides: null, light_reset: true },
    ])
  })
})

describe.skipIf(!process.env.TEST_DATABASE_URL)('073_tournament_play_visibility migration', () => {
  const SCHEMA_073 = 'mig_073_test'
  let admin: Kysely<Database>
  let db: Kysely<Database>

  beforeAll(async () => {
    admin = createDb(url)
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_073} CASCADE`).execute(admin)
    await sql.raw(`CREATE SCHEMA ${SCHEMA_073}`).execute(admin)
    db = createDb(`${url}${url.includes('?') ? '&' : '?'}options=-c%20search_path%3D${SCHEMA_073}`)
    await runMigrations(db, { until: '071_tournament_spots.sql' })
    for (const access of ['public', 'friends', 'invite', 'in_person'])
      await sql`INSERT INTO tournaments (id, kind, access, name, game_id, game_config, format, team_size, max_entries)
        VALUES (${access}, 'community', ${access}, ${access}, 'x01', '{}', 'single_elimination', 1, 8)`.execute(db)
    await runMigrations(db)
  })

  afterAll(async () => {
    await db.destroy()
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_073} CASCADE`).execute(admin)
    await admin.destroy()
  })

  it('keeps every tournament as it behaved: in person was public with the players added by the organizers', async () => {
    const rows = await db.selectFrom('tournaments').select(['id', 'play', 'preselected', 'visibility']).orderBy('id').execute()
    expect(rows).toEqual([
      { id: 'friends', play: 'online', preselected: false, visibility: 'friends' },
      { id: 'in_person', play: 'in_person', preselected: true, visibility: 'public' },
      { id: 'invite', play: 'online', preselected: false, visibility: 'invite' },
      { id: 'public', play: 'online', preselected: false, visibility: 'public' },
    ])
  })

  it('refuses players added by the organizers online, and a private tournament nobody is added to', async () => {
    const insert = (id: string, play: string, preselected: boolean, visibility: string) =>
      sql`INSERT INTO tournaments (id, kind, play, preselected, visibility, name, game_id, game_config, format, team_size, max_entries)
        VALUES (${id}, 'community', ${play}, ${preselected}, ${visibility}, ${id}, 'x01', '{}', 'single_elimination', 1, 8)`.execute(db)
    await expect(insert('a', 'online', true, 'public')).rejects.toThrow(/tournaments_preselected_in_person/)
    await expect(insert('b', 'in_person', false, 'private')).rejects.toThrow(/tournaments_private_preselected/)
    await insert('c', 'in_person', true, 'private')
  })
})

describe.skipIf(!process.env.TEST_DATABASE_URL)('115_seasons migration', () => {
  const SCHEMA_115 = 'mig_115_test'
  let admin: Kysely<Database>
  let db: Kysely<Database>
  const ledger: [string, string, string, number][] = [
    ['game', 'game', 'g1', 120],
    ['daily', 'daily', '2026-11-02', 50],
    ['milestone', 'achievement', 'g1', 300],
    ['admin', 'admin', 'grant-1', 4000],
    ['tournament', 'tournament', 't1', 500],
    ['mission', 'mission', 'm1', 100],
  ]
  const total = ledger.reduce((a, [, , , n]) => a + n, 0)

  beforeAll(async () => {
    admin = createDb(url)
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_115} CASCADE`).execute(admin)
    await sql.raw(`CREATE SCHEMA ${SCHEMA_115}`).execute(admin)
    db = createDb(`${url}${url.includes('?') ? '&' : '?'}options=-c%20search_path%3D${SCHEMA_115}`)
    await runMigrations(db, { until: '113_maintenance_notice.sql' })
    await sql`INSERT INTO "user" (id, name, email) VALUES ('vet', 'Vet', 'v@example.com'), ('fresh', 'Fresh', 'f@example.com')`.execute(db)
    for (const [kind, sourceType, sourceId, amount] of ledger)
      await sql`INSERT INTO xp_ledger (user_id, kind, source_type, source_id, amount, local_date)
        VALUES ('vet', ${kind}, ${sourceType}, ${sourceId}, ${amount}, '2026-11-02')`.execute(db)
    await sql`INSERT INTO user_progress (user_id, xp_total, level, streak_current, streak_best, streak_last_date, freezes)
      VALUES ('vet', ${total}, 14, 3, 30, '2026-11-02', 2), ('fresh', 0, 1, 0, 0, NULL, 1)`.execute(db)
    await sql`INSERT INTO user_unlocks (user_id, perk_id, source)
      VALUES ('vet', 'title.ton-chaser', 'level'), ('vet', 'banner.gold', 'streak'),
             ('vet', 'colors.oche-red', 'event'), ('vet', 'badge.supporter', 'admin:a')`.execute(db)
    await runMigrations(db)
  })

  afterAll(async () => {
    await db.destroy()
    await sql.raw(`DROP SCHEMA IF EXISTS ${SCHEMA_115} CASCADE`).execute(admin)
    await admin.destroy()
  })

  it('makes Season 1, the opening season, on the season-1 track', async () => {
    const rows = await db.selectFrom('seasons').select(['id', 'name', 'track', 'starts_at', 'ends_at']).execute()
    expect(rows).toEqual([
      {
        id: 1,
        name: 'Opening season',
        track: 'season-1',
        starts_at: new Date('2026-09-30T22:00:00Z'),
        ends_at: new Date('2027-03-31T21:59:59Z'),
      },
    ])
  })

  it('puts every ledger row and every total in Season 1, and keeps streaks and unlocks as they were', async () => {
    const seasons = await db.selectFrom('xp_ledger').select('season_id').distinct().execute()
    expect(seasons).toEqual([{ season_id: 1 }])
    expect(await db.selectFrom('season_progress').select(['user_id', 'season_id', 'xp', 'level']).execute()).toEqual([
      { user_id: 'vet', season_id: 1, xp: total, level: 14 },
    ])
    const streak = await db
      .selectFrom('user_progress')
      .select(['user_id', 'streak_current', 'streak_best', 'freezes'])
      .orderBy('user_id')
      .execute()
    expect(streak).toEqual([
      { user_id: 'fresh', streak_current: 0, streak_best: 0, freezes: 1 },
      { user_id: 'vet', streak_current: 3, streak_best: 30, freezes: 2 },
    ])
    const unlocks = await db.selectFrom('user_unlocks').select('perk_id').where('user_id', '=', 'vet').orderBy('perk_id').execute()
    expect(unlocks.map(u => u.perk_id)).toEqual(['badge.supporter', 'banner.gold', 'colors.oche-red', 'title.ton-chaser'])
  })

  it('needs a season on every new ledger row', async () => {
    await expect(
      sql`INSERT INTO xp_ledger (user_id, kind, source_type, source_id, amount, local_date)
        VALUES ('vet', 'game', 'game', 'g2', 10, '2026-12-01')`.execute(db),
    ).rejects.toThrow(/season_id/)
  })
})
