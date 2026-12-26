// The courses a player can pick (schema/api-v1.yaml, browseMinigolfCourses and previewMinigolfCourse):
// the course picker's lists, the Browse page's filters as the page address holds them, and the
// words on a course's card and preview.
import { api } from '$lib/api'
import type { components, operations } from '$lib/api/schema'
import { plural } from '$lib/fmt'
import { holeTags } from './editor/course'

export type CourseCard = components['schemas']['MinigolfCourseCard']
export type CoursePreview = components['schemas']['MinigolfCoursePreview']
export type CourseSource = CourseCard['source']
type BrowseQuery = NonNullable<operations['browseMinigolfCourses']['parameters']['query']>
export type CatalogSort = NonNullable<BrowseQuery['sort']>

/** The game's random course: no holes of its own, so it has no preview. */
export const MIXED_COURSE = 'mixed'

export const DIFFICULTY_LABEL = { 1: 'Easy', 2: 'Medium', 3: 'Hard' } as const
export type Difficulty = keyof typeof DIFFICULTY_LABEL
export const DIFFICULTIES: readonly Difficulty[] = [1, 2, 3]

export const SOURCE_LABEL: Record<CourseSource, string> = {
  official: 'Official',
  mine: 'Mine',
  friends: "Friends'",
  community: 'Community',
}
/** The sources that need user courses (minigolf.userCourses.enabled). */
export const USER_SOURCES: CourseSource[] = ['mine', 'friends', 'community']
const SOURCES: readonly CourseSource[] = ['official', ...USER_SOURCES]

export const SORT_LABEL: Record<CatalogSort, string> = {
  popular: 'Most played',
  newest: 'Newest',
  name: 'Name',
  recent: 'Played recently',
  rating: 'Top rated',
}
/** `rating` only while minigolf.ratings.enabled is on: `sortsFor`. */
export const SORTS: readonly CatalogSort[] = ['popular', 'newest', 'name', 'recent', 'rating']
export const sortsFor = (ratings: boolean): readonly CatalogSort[] => (ratings ? SORTS : SORTS.filter(s => s !== 'rating'))

/** Course lengths to filter by, in holes. */
export const HOLE_RANGES = {
  short: { label: '1–6 holes', min: 1, max: 6 },
  nine: { label: '7–9 holes', min: 7, max: 9 },
  long: { label: '10+ holes', min: 10, max: undefined },
} as const
export type HoleRange = keyof typeof HOLE_RANGES
export const HOLE_RANGE_KEYS: readonly HoleRange[] = ['short', 'nine', 'long']

// The server names a feature by its hole element or item kind; one it adds later reads as its own name
const FEATURE_LABEL: Record<string, string> = {
  walls: 'Walls',
  bumpers: 'Bumpers',
  slopes: 'Slopes',
  terrain: 'Raised ground',
  bridge: 'Bridges',
}
export const featureLabel = (f: string): string => FEATURE_LABEL[f] ?? f.charAt(0).toUpperCase() + f.slice(1)

/** "9 holes · par 27 · Easy" */
export const courseLine = (c: CourseCard): string => `${plural(c.holeCount, 'hole')} · par ${c.par} · ${DIFFICULTY_LABEL[c.difficulty]}`

/** "Official", "by @lena", "by you". */
export function authorLine(c: CourseCard): string {
  if (c.source === 'official') return 'Official'
  if (c.source === 'mine') return 'by you'
  return `by ${c.authorName ?? 'a player'}`
}

/** " · @lena" after a friend's or a community course's line; nothing for an official course or your own. */
export const authorTag = (c: CourseCard): string =>
  (c.source === 'friends' || c.source === 'community') && c.authorName ? ` · @${c.authorName}` : ''

/** "Hole 1 of 9 · par 2 · slope · 1 bumper" */
export function holeLine(holes: CoursePreview['holes'], i: number): string {
  const h = holes[i]
  const tags = holeTags(h)
  return `Hole ${i + 1} of ${holes.length} · par ${h.par}${tags ? ` · ${tags}` : ''}`
}

/** The straight distance from tee to cup, in metres ("4.2 m"). */
export function teeToCup(h: CoursePreview['holes'][number]): string {
  const mm = Math.hypot(h.cup.at[0] - h.tee[0], h.cup.at[1] - h.tee[1])
  return `${(mm / 1000).toFixed(1)} m`
}

export type BrowseFilters = {
  source: CourseSource | null
  search: string
  difficulty: Difficulty | null
  holes: HoleRange | null
  features: string[]
  played: boolean | null
  sort: CatalogSort
}

export const NO_FILTERS: BrowseFilters = {
  source: null,
  search: '',
  difficulty: null,
  holes: null,
  features: [],
  played: null,
  sort: 'popular',
}

const oneOf = <T extends string>(value: string | null, options: readonly T[]): T | null => options.find(o => o === value) ?? null

/** The filters an address's query holds; anything it doesn't name, or names wrongly, is unset. */
export function parseFilters(query: string | undefined): BrowseFilters {
  const q = new URLSearchParams(query ?? '')
  return {
    source: oneOf(q.get('source'), SOURCES),
    search: q.get('q') ?? '',
    difficulty: DIFFICULTIES.find(d => String(d) === q.get('difficulty')) ?? null,
    holes: oneOf(q.get('holes'), HOLE_RANGE_KEYS),
    features: (q.get('features') ?? '').split(',').filter(f => /^[a-zA-Z]+$/.test(f)),
    played: q.get('played') === 'yes' ? true : q.get('played') === 'no' ? false : null,
    sort: oneOf(q.get('sort'), SORTS) ?? 'popular',
  }
}

/** The query for `f`, naming only what differs from no filters. */
export function filtersToQuery(f: BrowseFilters): string {
  const q = new URLSearchParams()
  if (f.source) q.set('source', f.source)
  if (f.search.trim()) q.set('q', f.search.trim())
  if (f.difficulty) q.set('difficulty', String(f.difficulty))
  if (f.holes) q.set('holes', f.holes)
  if (f.features.length) q.set('features', f.features.join(','))
  if (f.played !== null) q.set('played', f.played ? 'yes' : 'no')
  if (f.sort !== 'popular') q.set('sort', f.sort)
  return q.toString()
}

/** Whether anything narrows the list (the sort and the source don't). */
export const isFiltered = (f: BrowseFilters): boolean =>
  !!f.search.trim() || f.difficulty !== null || f.holes !== null || f.features.length > 0 || f.played !== null

export const PAGE_SIZE = 24

export type CatalogPage = { courses: CourseCard[]; total: number; features?: string[] }

/** One page of courses; null if the request failed. */
export async function loadCatalog(f: Partial<BrowseFilters>, offset = 0, limit = PAGE_SIZE): Promise<CatalogPage | null> {
  const range = f.holes ? HOLE_RANGES[f.holes] : null
  const query: BrowseQuery = {
    ...(f.source && { source: f.source }),
    ...(f.search?.trim() && { search: f.search.trim() }),
    ...(f.difficulty && { difficulty: f.difficulty }),
    ...(range && { minHoles: range.min, ...(range.max && { maxHoles: range.max }) }),
    ...(f.features?.length && { features: f.features.join(',') }),
    ...(f.played != null && { played: f.played }),
    ...(f.sort && f.sort !== 'popular' && { sort: f.sort }),
    ...(offset > 0 && { offset }),
    limit,
  }
  const res = await api.GET('/api/minigolf/browse', { params: { query } })
  return res.data ?? null
}

// A course's preview, kept for the page's life: the picker and the selected card ask for the same ones
const previews = new Map<string, Promise<CoursePreview | null>>()

/** A course's card and holes; null if it doesn't exist, isn't published or the player may not see it. */
export function loadPreview(id: string): Promise<CoursePreview | null> {
  let p = previews.get(id)
  if (!p) {
    p = api.GET('/api/minigolf/courses/{id}/preview', { params: { path: { id } } }).then(res => {
      // A failed request is asked again next time; a 404 stays an answer
      if (!res.data && res.response.status !== 404) previews.delete(id)
      return res.data ?? null
    })
    previews.set(id, p)
  }
  return p
}

/** Forgets the kept previews (tests). */
export const clearPreviews = (): void => previews.clear()

export type PickerGroups = { label: string; courses: CourseCard[] }[]

/**
 * The course picker's list: the official courses, the ones the player played lately, then their
 * own, each course once, plus `current` at the top when it is in none of them (a course picked
 * on the Browse page). Null if the official list failed to load.
 */
export async function loadPickerGroups(current: CourseCard | null): Promise<{ groups: PickerGroups; total: number } | null> {
  const [official, recent, mine, all] = await Promise.all([
    loadCatalog({ source: 'official', sort: 'name' }, 0, 48),
    loadCatalog({ played: true, sort: 'recent' }, 0, 5),
    loadCatalog({ source: 'mine', sort: 'newest' }, 0, 5),
    loadCatalog({}, 0, 1),
  ])
  if (!official) return null
  const seen = new Set<string>()
  const fresh = (list: CourseCard[] | undefined) => (list ?? []).filter(c => !seen.has(c.id) && (seen.add(c.id), true))
  const groups = [
    { label: 'Official', courses: fresh(official.courses) },
    { label: 'Played recently', courses: fresh(recent?.courses) },
    { label: 'Yours', courses: fresh(mine?.courses) },
  ]
  if (current && !seen.has(current.id)) groups.unshift({ label: 'This game', courses: [current] })
  return { groups: groups.filter(g => g.courses.length > 0), total: all?.total ?? official.total }
}
