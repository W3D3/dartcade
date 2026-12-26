// Course cards and holes as the catalog API returns them, for the course picker and Browse tests.
import type { CourseCard, CoursePreview } from '$lib/minigolf/catalog'

type ApiHole = CoursePreview['holes'][number]

export const hole = (id: string, par = 2, extra: Partial<ApiHole> = {}): ApiHole => ({
  id,
  name: `Hole ${id}`,
  par,
  outline: [
    [0, 0],
    [500, 0],
    [500, 3000],
    [0, 3000],
  ],
  walls: [],
  bumpers: [],
  slopes: [],
  tee: [250, 2750],
  cup: { at: [250, 300], r: 80 },
  ...extra,
})

export const card = (id: string, extra: Partial<CourseCard> = {}): CourseCard => ({
  id,
  ownerUserId: null,
  source: 'official',
  name: `Course ${id}`,
  description: '',
  difficulty: 2,
  authorName: null,
  holeCount: 3,
  par: 7,
  plays: 0,
  publishedAt: '2026-12-01T10:00:00Z',
  lastPlayedAt: null,
  features: [],
  thumbnail: hole(`${id}-1`),
  ...extra,
})

export const preview = (c: CourseCard, pars = [2, 2, 3]): CoursePreview => ({
  course: c,
  holes: pars.map((p, i) => hole(`${c.id}-${i + 1}`, p)),
})
