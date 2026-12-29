import { describe, expect, it } from 'vitest'
import { currentOf, seasonProblem, seasonStatus } from './seasons.js'

const at = (iso: string) => new Date(iso)
const s1 = { id: 1, startsAt: at('2026-10-01T00:00:00Z'), track: 'season-1' }
const s2 = { id: 2, startsAt: at('2027-04-01T00:00:00Z'), track: 'season-1' }
const seasons = [s1, s2]
const draft = (o: Partial<{ name: string; track: string; startsAt: Date; endsAt: Date }> = {}) => ({
  name: 'Second',
  track: 'season-1',
  startsAt: at('2027-10-01T00:00:00Z'),
  endsAt: at('2028-03-31T00:00:00Z'),
  ...o,
})

describe('seasons', () => {
  it('runs the latest started season, and before any start the first', () => {
    expect(currentOf(seasons, at('2026-01-01T00:00:00Z'))?.id).toBe(1)
    expect(currentOf(seasons, at('2026-12-01T00:00:00Z'))?.id).toBe(1)
    expect(currentOf(seasons, at('2027-05-01T00:00:00Z'))?.id).toBe(2)
    expect(seasons.map(s => seasonStatus(s, seasons, at('2026-12-01T00:00:00Z')))).toEqual(['current', 'scheduled'])
    expect(seasons.map(s => seasonStatus(s, seasons, at('2027-05-01T00:00:00Z')))).toEqual(['past', 'current'])
  })

  it('takes a new season only in the future, after every other start, on a known track', () => {
    const now = at('2026-12-01T00:00:00Z')
    expect(seasonProblem(draft(), null, seasons, now)).toBeNull()
    expect(seasonProblem(draft({ name: ' ' }), null, seasons, now)).toMatch(/name/)
    expect(seasonProblem(draft({ track: 'season-9' }), null, seasons, now)).toMatch(/track/)
    expect(seasonProblem(draft({ endsAt: at('2027-01-01T00:00:00Z') }), null, seasons, now)).toMatch(/after the start/)
    expect(seasonProblem(draft({ startsAt: at('2026-11-01T00:00:00Z') }), null, seasons, now)).toMatch(/future/)
    expect(seasonProblem(draft({ startsAt: at('2027-03-01T00:00:00Z') }), null, seasons, now)).toMatch(/after every earlier/)
  })

  it('keeps seasons in number order: a scheduled one never moves past a later one', () => {
    const now = at('2026-12-01T00:00:00Z')
    const s3 = { id: 3, startsAt: at('2027-10-01T00:00:00Z'), track: 'season-1' }
    const three = [s1, s2, s3]
    const moved = draft({ startsAt: at('2027-11-01T00:00:00Z'), endsAt: at('2028-03-31T00:00:00Z') })
    expect(seasonProblem(moved, s2, three, now)).toBe('It has to start before every later season.')
    expect(seasonProblem(draft({ startsAt: at('2027-06-01T00:00:00Z') }), s2, three, now)).toBeNull()
    expect(seasonProblem(draft({ startsAt: at('2027-11-01T00:00:00Z') }), null, three, now)).toBeNull()
  })

  it('lets a scheduled season move, and a started one change only its name and end', () => {
    const now = at('2026-12-01T00:00:00Z')
    expect(seasonProblem(draft({ startsAt: at('2027-05-01T00:00:00Z') }), s2, seasons, now)).toBeNull()
    const started = { ...draft({ startsAt: s1.startsAt }), name: 'Renamed' }
    expect(seasonProblem(started, s1, seasons, now)).toBeNull()
    expect(seasonProblem({ ...started, startsAt: at('2026-10-02T00:00:00Z') }, s1, seasons, now)).toMatch(/keeps its start/)
  })
})
