import { describe, expect, it } from 'vitest'
import type { components } from '$lib/api/schema'
import type { MissionCard } from '$lib/missions/view'
import { continuing, creationsOf, editedWhen, matches, sortCreations, type Creation } from './view'

type HoleRow = components['schemas']['MinigolfHoleRow']
type CourseRow = components['schemas']['MinigolfCourse']
type ApiHole = components['schemas']['MinigolfHole']

const lane = (name: string, par = 2): ApiHole => ({
  id: name,
  name,
  par,
  outline: [
    [0, 0],
    [600, 0],
    [600, 2000],
    [0, 2000],
  ],
  walls: [],
  bumpers: [],
  slopes: [],
  tee: [300, 1750],
  cup: { at: [300, 300], r: 80 },
})

const mission = (id: string, o: Partial<MissionCard> = {}): MissionCard => ({
  id,
  mission: {
    name: `Mission ${id}`,
    description: '',
    difficulty: 'easy',
    order: 'any',
    onFail: 'retry',
    pause: true,
    rankBy: 'time',
    steps: [
      { type: 'hit', targets: ['S20'], hits: 3, inARow: false, order: 'any' },
      { type: 'hit', targets: ['B'], hits: 1, inARow: false, order: 'any' },
    ],
    timeLimit: 900,
  },
  visibility: 'private',
  official: false,
  author: { id: 'me', name: 'Me' },
  plays: 0,
  yourBest: null,
  friendsBest: null,
  tries: 0,
  hidden: null,
  canEdit: true,
  draft: false,
  tested: false,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
  ...o,
})

const hole = (id: string, o: Partial<HoleRow> = {}): HoleRow => ({
  id,
  ownerUserId: 'me',
  published: null,
  draft: lane(id),
  version: 1,
  updatedAt: '2026-12-02T10:00:00Z',
  publishedAt: null,
  usedBy: 0,
  ...o,
})

const course = (id: string, holeIds: string[], o: Partial<CourseRow> = {}): CourseRow => ({
  id,
  ownerUserId: 'me',
  authorName: 'Me',
  visibility: 'private',
  published: null,
  draft: { name: `Course ${id}`, description: '', difficulty: 1, holeIds },
  version: 1,
  updatedAt: '2026-12-03T10:00:00Z',
  publishedAt: null,
  hasChanges: true,
  ...o,
})

const at = '2026-12-01T00:00:00Z'
const byKey = (list: Creation[]) => Object.fromEntries(list.map(c => [c.key, c]))

describe('creationsOf', () => {
  const published = { name: 'Friday Nine', description: '', difficulty: 1 as const, holeIds: ['lantern', 'keyhole'] }
  const { mine, shared } = creationsOf({
    missions: [mission('m1'), mission('m2', { visibility: 'public', plays: 41 }), mission('m3', { official: true })],
    sharedMissions: [mission('f1', { author: { id: 'lena', name: 'Lena' }, visibility: 'friends' })],
    holes: [
      hole('draft-hole'),
      hole('lantern', { published: lane('lantern', 3), draft: null, publishedAt: at, usedBy: 2 }),
      hole('keyhole', { published: lane('keyhole', 4), draft: lane('keyhole', 4), publishedAt: at, usedBy: 1 }),
      hole('official', { ownerUserId: null, published: lane('official'), draft: null, publishedAt: at }),
      hole('broken', { draft: { ...lane('broken'), outline: 'nope' } as unknown as ApiHole }),
    ],
    courses: [
      course('new', []),
      course('nine', ['lantern', 'keyhole'], { visibility: 'public', published, draft: null, publishedAt: at, hasChanges: false }),
    ],
    coursePlays: { nine: 23 },
    sharedCourses: [],
    sharedHoles: [],
  })
  const c = byKey(mine)

  it('reads who sees each one: Draft until published, then Only me, Friends, Public or Official', () => {
    expect(c['mission:m1'].status).toBe('private')
    expect(c['mission:m2'].status).toBe('public')
    expect(c['mission:m3'].status).toBe('official')
    expect(c['hole:draft-hole'].status).toBe('draft')
    expect(c['hole:lantern'].status).toBe('public')
    expect(c['hole:official'].status).toBe('official')
    expect(c['course:new'].status).toBe('draft')
    expect(c['course:nine'].status).toBe('public')
  })

  it("leaves out a hole whose content doesn't parse", () => {
    expect(c['hole:broken']).toBeUndefined()
  })

  it('says the facts the card shows', () => {
    expect(c['mission:m2'].facts).toBe('2 steps · any order · 15 min · 41 plays')
    expect(c['hole:lantern'].facts).toBe('par 3 · used in 2 courses')
    expect(c['hole:draft-hole'].facts).toBe('par 2 · not in a course yet')
    expect(c['course:nine'].facts).toBe('2 holes · par 7 · 23 plays')
    expect([c['course:nine'].stat, c['hole:lantern'].stat, c['mission:m1'].stat]).toEqual(['23 plays', 'used in 2 courses', null])
  })

  it('marks what has something to publish as unfinished, and Continue lists them newest first', () => {
    expect(mine.filter(x => x.unfinished).map(x => x.key)).toEqual(['course:new', 'hole:draft-hole', 'hole:keyhole'])
    expect(continuing(mine).map(x => x.key)).toEqual(['course:new', 'hole:draft-hole'])
    expect(c['course:new'].progress).toBe('0 holes · needs holes')
  })

  it('plays a mission in its dialog, a hole on Test putt, a published course on the Play page, an unpublished one not at all', () => {
    expect(c['mission:m1'].play).toMatchObject({ kind: 'mission' })
    expect(c['hole:lantern'].play).toEqual({ kind: 'link', href: '#/create/minigolf/holes/lantern?putt=1' })
    // an admin's official hole opens in Create's editor too, never under /admin
    expect(c['hole:official'].editHref).toBe('#/create/minigolf/holes/official')
    expect(Object.values(c).every(x => !x.editHref.includes('/admin'))).toBe(true)
    expect(c['course:nine'].play).toEqual({ kind: 'link', href: '#/play?course=nine' })
    expect(c['course:new'].play).toBeNull()
  })

  it("names a friend's mission's author and copies it into a new one", () => {
    expect(shared).toMatchObject([{ key: 'mission:f1', author: 'Lena', copy: { kind: 'link', href: '#/play/missions/new?from=f1' } }])
  })

  it('filters by kind and Drafts, and sorts by name', () => {
    expect(mine.filter(x => matches(x, 'course')).map(x => x.id)).toEqual(['new', 'nine'])
    expect(mine.filter(x => matches(x, 'drafts'))).toHaveLength(3)
    expect(sortCreations(mine, 'name')[0].name).toBe('Course new')
  })
})

describe('friends-only courses', () => {
  it('reads Friends on a course for friends and on its holes, Public winning for a hole in a public course too', () => {
    const live = (id: string) => hole(id, { published: lane(id), draft: null, publishedAt: at })
    const pub = (holeIds: string[]) => ({ name: 'P', description: '', difficulty: 1 as const, holeIds })
    const { mine } = creationsOf({
      missions: [],
      sharedMissions: [],
      holes: [live('both'), live('pals-only'), live('mine-only')],
      courses: [
        course('pals', ['both', 'pals-only'], {
          visibility: 'friends',
          published: pub(['both', 'pals-only']),
          draft: null,
          hasChanges: false,
        }),
        course('open', ['both'], { visibility: 'public', published: pub(['both']), draft: null, hasChanges: false }),
      ],
      coursePlays: {},
      sharedCourses: [],
      sharedHoles: [],
    })
    const c = byKey(mine)
    expect(c['course:pals'].status).toBe('friends')
    expect(c['hole:pals-only'].status).toBe('friends')
    expect(c['hole:both'].status).toBe('public')
    expect(c['hole:mine-only'].status).toBe('private')
  })
})

describe('draft missions', () => {
  it('reads Draft, unfinished and not tested yet, and plays a test run', () => {
    const { mine } = creationsOf({
      missions: [mission('d', { draft: true, tested: false, visibility: 'public' }), mission('t', { draft: true, tested: true })],
      sharedMissions: [],
      holes: [],
      courses: [],
      coursePlays: {},
      sharedCourses: [],
      sharedHoles: [],
    })
    const c = byKey(mine)
    expect(c['mission:d']).toMatchObject({
      status: 'draft',
      unfinished: true,
      progress: '2 steps · not tested yet',
      facts: 'draft · not tested yet · 2 steps · any order · 15 min',
      play: { kind: 'test', id: 'd' },
    })
    expect(c['mission:t']).toMatchObject({ status: 'draft', unfinished: true, progress: '2 steps' })
    expect(continuing(mine).map(x => x.key)).toContain('mission:d')
    expect(mine.filter(x => matches(x, 'drafts'))).toHaveLength(2)
  })
})

describe('shared golf', () => {
  it("shares a friend's course and its holes, each copied by its id, the hole credited to the course's author", () => {
    const pub = { name: 'Pals', description: '', difficulty: 1 as const, holeIds: ['lane'] }
    const { shared } = creationsOf({
      missions: [],
      sharedMissions: [],
      holes: [],
      courses: [],
      coursePlays: {},
      sharedCourses: [
        course('pals', ['lane'], { ownerUserId: 'lena', authorName: 'Lena', visibility: 'friends', published: pub, draft: null }),
      ],
      sharedHoles: [hole('lane', { ownerUserId: 'lena', published: lane('lane', 3), draft: null, publishedAt: at })],
    })
    expect(shared).toMatchObject([
      { key: 'course:pals', author: 'Lena', facts: '1 hole · par 3', copy: { kind: 'course', id: 'pals' } },
      { key: 'hole:lane', author: 'Lena', copy: { kind: 'hole', id: 'lane' } },
    ])
  })
})

describe('editedWhen', () => {
  const now = new Date(2026, 11, 14, 15, 0)
  it('says minutes, hours, yesterday, then the date', () => {
    expect(editedWhen(new Date(2026, 11, 14, 14, 59, 30).toISOString(), now)).toBe('just now')
    expect(editedWhen(new Date(2026, 11, 14, 14, 30).toISOString(), now)).toBe('30 min ago')
    expect(editedWhen(new Date(2026, 11, 14, 13, 0).toISOString(), now)).toBe('2 h ago')
    expect(editedWhen(new Date(2026, 11, 13, 20, 0).toISOString(), now)).toBe('yesterday')
    expect(editedWhen(new Date(2026, 11, 3, 9, 0).toISOString(), now)).toBe('3 Dec')
  })
})
