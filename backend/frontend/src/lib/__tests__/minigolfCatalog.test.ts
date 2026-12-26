import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CourseCard } from '$lib/minigolf/catalog'
import { card, hole } from './fixtures/minigolfCourses'

const get = vi.hoisted(() => vi.fn())
vi.mock('$lib/api', () => ({ api: { GET: get } }))

const { NO_FILTERS, clearPreviews, courseLine, filtersToQuery, holeLine, loadPickerGroups, loadPreview, parseFilters } =
  await import('$lib/minigolf/catalog')

const page = (courses: CourseCard[], total = courses.length) => ({ data: { courses, total }, response: { status: 200 } })

beforeEach(() => {
  get.mockReset()
  clearPreviews()
})

describe('the Browse filters in the address', () => {
  it('round-trip, naming only what differs from no filters', () => {
    const f = {
      source: 'friends',
      search: 'loop',
      difficulty: 2,
      holes: 'nine',
      features: ['bridge', 'walls'],
      played: false,
      sort: 'name',
    } as const
    expect(filtersToQuery(NO_FILTERS)).toBe('')
    expect(parseFilters(filtersToQuery({ ...f, features: [...f.features] }))).toEqual(f)
  })

  it('reads a wrong value as unset', () => {
    expect(parseFilters('source=enemies&difficulty=7&holes=lots&played=maybe&sort=random&features=a-b,ok')).toEqual({
      ...NO_FILTERS,
      features: ['ok'],
    })
  })
})

describe('the words', () => {
  it('say a course and a hole as the design does', () => {
    expect(courseLine(card('c', { holeCount: 9, par: 27, difficulty: 1 }))).toBe('9 holes · par 27 · Easy')
    const holes = [hole('a', 2, { bumpers: [{ at: [1, 1], r: 50 }] }), hole('b', 3)]
    expect(holeLine(holes, 0)).toBe('Hole 1 of 2 · par 2 · 1 bumper')
    expect(holeLine(holes, 1)).toBe('Hole 2 of 2 · par 3')
  })
})

describe('the course picker', () => {
  it('lists official, then played lately, then the player’s own, each course once, and counts every course', async () => {
    get.mockImplementation((_path: string, { params }: { params: { query: Record<string, unknown> } }) => {
      const q = params.query
      if (q.source === 'official') return Promise.resolve(page([card('o1'), card('o2')]))
      if (q.played) return Promise.resolve(page([card('o2'), card('r1')]))
      if (q.source === 'mine') return Promise.resolve(page([card('r1'), card('m1')]))
      return Promise.resolve(page([card('o1')], 40))
    })
    const r = await loadPickerGroups(null)
    expect(r?.total).toBe(40)
    expect(r?.groups.map(g => [g.label, g.courses.map(c => c.id)])).toEqual([
      ['Official', ['o1', 'o2']],
      ['Played recently', ['r1']],
      ['Yours', ['m1']],
    ])
  })

  it('puts the game’s course on top when it is in none of the lists, and fails when the official list does', async () => {
    get.mockResolvedValue(page([card('o1')]))
    const r = await loadPickerGroups(card('elsewhere'))
    expect(r?.groups[0]).toEqual({ label: 'This game', courses: [card('elsewhere')] })
    get.mockResolvedValue({ data: undefined, response: { status: 500 } })
    expect(await loadPickerGroups(null)).toBeNull()
  })
})

describe('loadPreview', () => {
  it('asks once per course, keeps a 404 as the answer and asks again after a failure', async () => {
    get.mockResolvedValue({ data: { course: card('c'), holes: [] }, response: { status: 200 } })
    await loadPreview('c')
    await loadPreview('c')
    expect(get).toHaveBeenCalledTimes(1)
    get.mockResolvedValue({ data: undefined, response: { status: 404 } })
    expect(await loadPreview('gone')).toBeNull()
    await loadPreview('gone')
    expect(get).toHaveBeenCalledTimes(2)
    get.mockResolvedValue({ data: undefined, response: { status: 503 } })
    await loadPreview('flaky')
    await loadPreview('flaky')
    expect(get).toHaveBeenCalledTimes(4)
  })
})
