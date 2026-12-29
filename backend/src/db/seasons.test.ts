import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { Kysely } from 'kysely'
import type { Database } from './schema.js'
import { openTestSchema } from './testSchema.js'
import { createSeason, deleteSeason, listSeasons, startSeason, updateSeason } from './seasons.js'
import { seasonAt } from './progression.js'
import { insertUsers } from '../test/fixtures.js'

describe.skipIf(!process.env.TEST_DATABASE_URL)('admin seasons', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  const now = new Date('2026-12-29T12:00:00Z')
  const draft = {
    name: 'Second season',
    track: 'season-1',
    startsAt: new Date('2027-04-01T00:00:00Z'),
    endsAt: new Date('2027-09-30T21:59:59Z'),
  }
  const audit = () => db.selectFrom('admin_audit').select(['action', 'target']).orderBy('id').execute()

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('admin_seasons_test'))
    await insertUsers(db, [{ id: 'admin', name: 'Admin', emailVerified: true, role: 'admin' }])
  })
  afterAll(async () => {
    await close()
  })

  it('schedules the next season after the last, and refuses one that reaches back', async () => {
    expect(await createSeason(db, 'admin', draft, now)).toEqual({ ok: { id: 2, ...draft } })
    expect(await createSeason(db, 'admin', { ...draft, startsAt: new Date('2027-03-01T00:00:00Z') }, now)).toEqual({
      problem: 'It has to start after every earlier season.',
    })
    const list = await listSeasons(db, now)
    expect(list.map(s => [s.id, s.status])).toEqual([
      [2, 'scheduled'],
      [1, 'current'],
    ])
    expect(await audit()).toEqual([{ action: 'season.create', target: 'season:2' }])
  })

  it('renames the current season but keeps its start', async () => {
    const s1 = (await listSeasons(db, now)).find(s => s.id === 1)!
    const renamed = { name: 'Opening', track: s1.track, startsAt: s1.startsAt, endsAt: s1.endsAt }
    expect(await updateSeason(db, 'admin', 1, renamed, now)).toEqual({ ok: { id: 1, ...renamed } })
    expect(await updateSeason(db, 'admin', 1, { ...renamed, startsAt: new Date('2026-10-02T00:00:00Z') }, now)).toEqual({
      problem: 'A season that started keeps its start.',
    })
    expect(await updateSeason(db, 'admin', 9, renamed, now)).toBe('not-found')
  })

  it('starts the next season now, which then runs, and deletes only the last scheduled one', async () => {
    expect(await deleteSeason(db, 'admin', 1, now)).toEqual({ problem: 'Only a season that hasn’t started can be deleted.' })
    const started = await startSeason(db, 'admin', 2, now)
    expect(started).toMatchObject({ ok: { id: 2, startsAt: now } })
    expect((await seasonAt(db, new Date(now.getTime() + 1000))).id).toBe(2)
    expect(await startSeason(db, 'admin', 2, now)).toEqual({ problem: 'Only the next scheduled season can start now.' })
    const third = { ...draft, name: 'Third', startsAt: new Date('2027-10-01T00:00:00Z'), endsAt: new Date('2028-03-31T00:00:00Z') }
    expect(await createSeason(db, 'admin', third, now)).toMatchObject({ ok: { id: 3 } })
    expect(await deleteSeason(db, 'admin', 3, now)).toMatchObject({ ok: { id: 3 } })
    expect((await audit()).map(a => a.action)).toEqual(['season.create', 'season.update', 'season.start', 'season.create', 'season.delete'])
  })
})
