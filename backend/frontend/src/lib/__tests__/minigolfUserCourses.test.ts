import { describe, it, expect, vi } from 'vitest'
import { render } from 'svelte/server'
import { writable } from 'svelte/store'
import { ADMIN_AREA, PLAYER_AREA, limitMessage, listedCourses, makesOfficial, mayEdit } from '$lib/minigolf/editor/area'
import { userCourseCards, type CourseRow } from '$lib/minigolf/editor/course'
import { minigolfCoursesTrail } from '$lib/admin/breadcrumbs'

const user = writable<{ id: string; isAdmin: boolean } | null>(null)
const userCoursesFlag = writable(false)
vi.mock('$lib/auth', () => ({ currentUser: user }))
vi.mock('$lib/flags', () => ({ flag: () => userCoursesFlag, flagsLoaded: writable(true) }))
vi.mock('$lib/components/Layout.svelte', () => import('./fixtures/PassthroughLayout.svelte'))
vi.mock('svelte-spa-router', () => ({ push: vi.fn(), location: writable('/'), querystring: writable('') }))

const { default: MinigolfCourses } = await import('../../routes/MinigolfCourses.svelte')
const { default: CourseHeader } = await import('../components/minigolf/editor/CourseHeader.svelte')
const { default: PhoneBanner } = await import('../components/minigolf/editor/PhoneBanner.svelte')

const content = (name: string) => ({ name, description: '', difficulty: 1 as const, holeIds: ['a', 'b'] })
const course = (id: string, extra: Partial<CourseRow> = {}): CourseRow => ({
  id,
  ownerUserId: null,
  visibility: 'official',
  authorName: null,
  published: content(id),
  version: 1,
  updatedAt: '2026-01-01T00:00:00.000Z',
  publishedAt: null,
  ...extra,
})

describe('which holes are official', () => {
  it("makes a hole official in the admin area or inside an official course, else the player's own", () => {
    expect(makesOfficial(ADMIN_AREA, null)).toBe(true)
    expect(makesOfficial(PLAYER_AREA, { ownerUserId: null })).toBe(true)
    expect(makesOfficial(PLAYER_AREA, { ownerUserId: 'u1' })).toBe(false)
    expect(makesOfficial(PLAYER_AREA, null)).toBe(false)
  })
})

describe('who may edit', () => {
  it('lets a player in only with the flag, and only in the player area', () => {
    const player = { isAdmin: false }
    expect(mayEdit(PLAYER_AREA, player, false)).toBe(false)
    expect(mayEdit(PLAYER_AREA, player, true)).toBe(true)
    expect(mayEdit(ADMIN_AREA, player, true)).toBe(false)
    expect(mayEdit(ADMIN_AREA, { isAdmin: true }, false)).toBe(true)
  })
  it("lists only the player's own courses in the player area", () => {
    const all = [course('official'), course('mine', { ownerUserId: 'p' }), course('theirs', { ownerUserId: 'q', visibility: 'public' })]
    expect(listedCourses(PLAYER_AREA, all, 'p').map(c => c.id)).toEqual(['mine'])
    expect(listedCourses(PLAYER_AREA, all, 'a', true).map(c => c.id)).toEqual(['official'])
    expect(listedCourses(ADMIN_AREA, all, 'a')).toHaveLength(3)
  })
})

describe('user course picker group', () => {
  it('keeps the published courses players made, with author and size', () => {
    const cards = userCourseCards([
      course('official'),
      course('draft', { ownerUserId: 'p', visibility: 'private', published: null }),
      course('user', { ownerUserId: 'p', visibility: 'public', authorName: 'Pat' }),
      course('friend', { ownerUserId: 'f', visibility: 'friends', authorName: 'Fay' }),
    ])
    expect(cards).toEqual([
      { id: 'user', name: 'user', sub: 'by Pat · 2 holes' },
      { id: 'friend', name: 'friend', sub: 'by Fay · 2 holes' },
    ])
  })
})

describe('limits and breadcrumbs', () => {
  it('says what to do about each limit', () => {
    expect(limitMessage('published', 5)).toBe('You can have 5 published courses. Unpublish one first.')
    expect(limitMessage('courseHoles', 18)).toBe('A course can have 18 holes at most.')
  })
  it('starts the player trail at Create and the admin trail at Admin', () => {
    expect(minigolfCoursesTrail('X', PLAYER_AREA).map(i => i.label)).toEqual(['Create', 'My courses', 'X'])
    expect(minigolfCoursesTrail(null, ADMIN_AREA).map(i => i.label)).toEqual(['Admin', 'Minigolf courses'])
  })
})

describe('the player course list', () => {
  it('is empty-stated and writable for a player with the flag, and blank without it', () => {
    user.set({ id: 'p', isAdmin: false })
    userCoursesFlag.set(false)
    expect(render(MinigolfCourses, { props: { params: null, area: PLAYER_AREA } }).body).not.toContain('New course')
    userCoursesFlag.set(true)
    const body = render(MinigolfCourses, { props: { params: null, area: PLAYER_AREA } }).body
    expect(body).toContain('New course')
    expect(body).toContain('My courses')
    expect(body).not.toContain('Admin')
  })
})

describe('PhoneBanner', () => {
  it('renders nothing off a phone', () => {
    expect(render(PhoneBanner).body).not.toContain("isn't made for phones")
  })
})

describe("an admin's course header in Create's editor", () => {
  const header = (official: boolean) =>
    render(CourseHeader, {
      props: {
        area: PLAYER_AREA,
        courseId: 'c1',
        courseName: 'Links',
        status: 'saved',
        savedAt: null,
        hasDraft: false,
        published: true,
        official,
        loaded: true,
        problems: [],
        onsharewith: () => {},
        onpublish: () => {},
        ondiscard: () => {},
        onunpublish: () => {},
        ondelete: () => {},
        onreload: () => {},
      },
    }).body

  it('trails Create and never links into admin', () => {
    const body = header(false)
    expect(body).toContain('href="#/create"')
    expect(body).toContain('href="#/create/minigolf/courses"')
    expect(body).not.toContain('/admin')
  })

  it('marks an official course, and only an official one', () => {
    expect(header(true)).toContain('Official course (admin)')
    expect(header(false)).not.toContain('Official course')
  })
})
