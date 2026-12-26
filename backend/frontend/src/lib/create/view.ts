// The Create page's items (Create, Create-Phone artboards): a mission, a minigolf hole or a course as
// one shape, so the page lists, filters and sorts them without asking which kind each is. One builder
// per kind turns an API row into it.
import type { components } from '$lib/api/schema'
import { dayMonth, daysAgo, calendarDaysAgo, plural } from '$lib/fmt'
import { hrefs } from '$lib/routes'
import { cardPills, type MissionCard } from '$lib/missions/view'
import { stepTitle } from '$shared/missions/describe'
import { holeChecks } from '$shared/minigolf/checks'
import { holeSchema } from '$shared/minigolf/holeSchema'
import type { Hole } from '$shared/minigolf/types'

type Creations = components['schemas']['Creations']
type HoleRow = components['schemas']['MinigolfHoleRow']
type CourseRow = components['schemas']['MinigolfCourse']

export type CreationKind = 'mission' | 'hole' | 'course'
/** The visibility chip: Draft (never published), Only me, Friends, Public, Official (an admin's). */
export type CreationStatus = 'draft' | 'private' | 'friends' | 'public' | 'official'

export type Creation = {
  key: string
  kind: CreationKind
  id: string
  name: string
  status: CreationStatus
  updatedAt: string
  /** The card's line: "3 steps · any order · 15 min", "9 holes · par 29 · 23 plays". */
  facts: string
  /** How much it is used, the phone row's right side: "23 plays", "used in 2 courses"; null: not yet. */
  stat: string | null
  /** Where it stands, for Continue: "par 4 · outline needs at least 3 points". */
  progress: string
  /** Not published yet, or changes waiting to be: in Continue and under Drafts. */
  unfinished: boolean
  editHref: string
  /** A mission opens the start dialog (a draft only ever starts a test run), a hole its Test putt, a published course the Play page; null: nothing to play yet. */
  play: { kind: 'mission'; card: MissionCard } | { kind: 'test'; id: string } | { kind: 'link'; href: string } | null
  preview: { kind: 'steps'; steps: string[] } | { kind: 'holes'; holes: Hole[] }
  /** A published course's ratings as its author sees them; undefined while ratings are off or for anything else. */
  rating?: components['schemas']['MinigolfRatingStats'] | null
}

/** A friend's creation under Shared with you: who made it and how to copy it (a mission in the builder, a course or hole made at once). */
export type SharedCreation = Creation & { author: string; copy: { kind: 'link'; href: string } | { kind: 'course' | 'hole'; id: string } }

export const KIND_LABEL: Record<CreationKind, string> = { mission: 'Mission', hole: 'Hole', course: 'Course' }
export const STATUS_LABEL: Record<CreationStatus, string> = {
  draft: 'Draft',
  private: 'Only me',
  friends: 'Friends',
  public: 'Public',
  official: 'Official',
}

export function missionCreation(card: MissionCard): Creation {
  const m = card.mission
  const pills = cardPills({ mission: m, official: false, draft: card.draft, tested: card.tested }).map(p => p.label.toLowerCase())
  return {
    key: `mission:${card.id}`,
    kind: 'mission',
    id: card.id,
    name: m.name,
    status: card.draft ? 'draft' : card.official ? 'official' : card.visibility,
    updatedAt: card.updatedAt,
    facts: [...pills, ...(card.plays > 0 ? [plural(card.plays, 'play')] : [])].join(' · '),
    stat: card.plays > 0 ? plural(card.plays, 'play') : null,
    progress: [plural(m.steps.length, 'step'), ...(card.draft && !card.tested ? ['not tested yet'] : [])].join(' · '),
    unfinished: card.draft,
    editHref: hrefs.missionEdit(card.id),
    play: card.draft ? { kind: 'test', id: card.id } : { kind: 'mission', card },
    preview: { kind: 'steps', steps: m.steps.map(stepTitle) },
  }
}

export function sharedMission(card: MissionCard): SharedCreation {
  return { ...missionCreation(card), author: card.author?.name ?? 'a player', copy: { kind: 'link', href: hrefs.missionNew(card.id) } }
}

/** The row's current content (its draft, else what is published); null if it doesn't parse. */
function contentOf(row: HoleRow): Hole | null {
  const parsed = holeSchema.safeParse(row.draft ?? row.published)
  return parsed.success ? parsed.data : null
}

/** The hole's first problem as Publish would see it, else "ready". */
function holeProblem(hole: Hole): string {
  const checks = holeChecks(hole)
  const first = checks.find(c => c.level === 'error') ?? checks.at(0)
  return first ? first.message.charAt(0).toLowerCase() + first.message.slice(1) : 'ready'
}

/** Who sees a published course, or a hole through the courses using it. */
type Shared = 'public' | 'friends'

/** `sharedHoles`: who sees each hole through the published courses of its owner using it (a player's course holds only their own holes). */
export function holeCreation(row: HoleRow, sharedHoles: ReadonlyMap<string, Shared>): Creation | null {
  const hole = contentOf(row)
  if (!hole) return null
  const official = row.ownerUserId === null
  const status: CreationStatus = row.published === null ? 'draft' : official ? 'official' : (sharedHoles.get(row.id) ?? 'private')
  const used = row.usedBy ?? 0
  return {
    key: `hole:${row.id}`,
    kind: 'hole',
    id: row.id,
    name: hole.name,
    status,
    updatedAt: row.updatedAt,
    facts: `par ${hole.par} · ${used > 0 ? `used in ${plural(used, 'course')}` : 'not in a course yet'}`,
    stat: used > 0 ? `used in ${plural(used, 'course')}` : null,
    progress: `par ${hole.par} · ${holeProblem(hole)}`,
    unfinished: row.published === null || row.draft !== null,
    editHref: hrefs.minigolfHole(row.id, official),
    play: { kind: 'link', href: hrefs.minigolfHole(row.id, official, 'putt=1') },
    preview: { kind: 'holes', holes: [hole] },
  }
}

export function courseCreation(row: CourseRow, holes: ReadonlyMap<string, Hole>, plays: number): Creation | null {
  const content = row.draft ?? row.published
  if (!content) return null
  const official = row.ownerUserId === null
  const its = content.holeIds.flatMap(id => holes.get(id) ?? [])
  const par = its.reduce((sum, h) => sum + h.par, 0)
  const status: CreationStatus =
    row.published === null
      ? 'draft'
      : official
        ? 'official'
        : row.visibility === 'public' || row.visibility === 'friends'
          ? row.visibility
          : 'private'
  const count = content.holeIds.length
  return {
    key: `course:${row.id}`,
    kind: 'course',
    id: row.id,
    name: content.name,
    status,
    updatedAt: row.updatedAt,
    facts: [plural(count, 'hole'), `par ${par}`, ...(plays > 0 ? [plural(plays, 'play')] : [])].join(' · '),
    stat: plays > 0 ? plural(plays, 'play') : null,
    progress: `${plural(count, 'hole')} · ${count === 0 ? 'needs holes' : row.published === null ? 'not published yet' : 'changes not published'}`,
    unfinished: row.published === null || !!row.hasChanges,
    editHref: hrefs.minigolfCourse(row.id, official),
    play: row.published ? { kind: 'link', href: hrefs.play(`course=${row.id}`) } : null,
    preview: { kind: 'holes', holes: its.slice(0, 4) },
    ...(row.published && row.ratingStats !== undefined && { rating: row.ratingStats }),
  }
}

const holesById = (rows: HoleRow[]) =>
  new Map(
    rows.flatMap(h => {
      const hole = contentOf(h)
      return hole ? [[h.id, hole] as const] : []
    }),
  )

/** Who sees each hole through the published courses using it; a hole in both a public and a friends course is public. */
function sharingOf(courses: CourseRow[]): Map<string, Shared> {
  const sharing = new Map<string, Shared>()
  for (const c of courses)
    if (c.visibility === 'public' || c.visibility === 'friends')
      for (const id of c.published?.holeIds ?? []) if (sharing.get(id) !== 'public') sharing.set(id, c.visibility)
  return sharing
}

/** Everything the user made, newest edit first, and the friends' creations shared with them: missions, courses, then their holes. */
export function creationsOf(data: Creations): { mine: Creation[]; shared: SharedCreation[] } {
  const ownHoles = holesById(data.holes)
  const ownSharing = sharingOf(data.courses)
  const mine = [
    ...data.missions.map(missionCreation),
    ...data.holes.flatMap(h => holeCreation(h, ownSharing) ?? []),
    ...data.courses.flatMap(c => courseCreation(c, ownHoles, data.coursePlays[c.id] ?? 0) ?? []),
  ]
  const theirHoles = holesById(data.sharedHoles)
  const theirSharing = sharingOf(data.sharedCourses)
  const authorOf = new Map(data.sharedCourses.flatMap(c => (c.published?.holeIds ?? []).map(id => [id, c.authorName] as const)))
  const author = (name: string | null | undefined) => name ?? 'a player'
  const shared: SharedCreation[] = [
    ...data.sharedMissions.map(sharedMission),
    ...data.sharedCourses.flatMap(c => {
      const course = courseCreation(c, theirHoles, 0)
      return course ? [{ ...course, author: author(c.authorName), copy: { kind: 'course' as const, id: c.id } }] : []
    }),
    ...data.sharedHoles.flatMap(h => {
      const hole = holeCreation(h, theirSharing)
      return hole ? [{ ...hole, author: author(authorOf.get(h.id)), copy: { kind: 'hole' as const, id: h.id } }] : []
    }),
  ]
  return { mine: sortCreations(mine, 'edited'), shared }
}

export const FILTERS = ['all', 'mission', 'hole', 'course', 'drafts'] as const
export type CreationFilter = (typeof FILTERS)[number]
export const FILTER_LABEL: Record<CreationFilter, string> = {
  all: 'All',
  mission: 'Missions',
  hole: 'Holes',
  course: 'Courses',
  drafts: 'Drafts',
}

export const matches = (c: Creation, f: CreationFilter): boolean => (f === 'all' ? true : f === 'drafts' ? c.unfinished : c.kind === f)

export const SORTS = ['edited', 'name'] as const
export type CreationSort = (typeof SORTS)[number]
export const SORT_LABEL: Record<CreationSort, string> = { edited: 'Recently edited', name: 'Name' }

export function sortCreations<T extends Creation>(list: T[], sort: CreationSort): T[] {
  return [...list].sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : b.updatedAt.localeCompare(a.updatedAt)))
}

/** Continue where you left off: the unfinished ones, newest edit first. */
export const continuing = (mine: Creation[], max = 2): Creation[] =>
  sortCreations(
    mine.filter(c => c.unfinished),
    'edited',
  ).slice(0, max)

/** "just now", "5 min ago", "2 h ago", "yesterday", "3 Dec". */
export function editedWhen(at: string, now: Date): string {
  const d = new Date(at)
  const mins = Math.floor((now.getTime() - d.getTime()) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const days = calendarDaysAgo(d, now)
  if (days === 0) return `${Math.floor(mins / 60)} h ago`
  return days === 1 ? daysAgo(d, now) : dayMonth(d)
}
