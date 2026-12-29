import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, unmount } from 'svelte'
import SeasonStrip from '../components/progress/SeasonStrip.svelte'
import LevelCard from '../components/progress/LevelCard.svelte'
import { seasonView, trackOf } from '../progress/season'

vi.mock('../progress/equip', () => ({ equip: vi.fn() }))

const season = { id: 1, name: 'Opening season', track: 'season-1', startsAt: '2026-09-30T22:00:00Z', endsAt: '2027-03-31T21:59:59Z' }

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

describe('season view', () => {
  it('names the season, its dates and the days left, as on the Progress board', () => {
    const v = seasonView(season, new Date('2026-12-29T12:00:00Z'), 'Europe/Vienna')
    expect(v).toMatchObject({
      badge: 'SEASON 1',
      name: 'Opening season',
      line: 'Season 1 · ends 31 Mar 2027',
      started: 'Started 1 Oct 2026',
      ends: 'Ends 31 Mar 2027 · 23:59',
      daysLeft: 93,
      after: 'Level, XP and the rewards track start over in Season 2. Everything you unlocked stays yours.',
    })
    expect(v.pct).toBe(49)
  })

  it('has no days left once the planned end has passed, and is full', () => {
    expect(seasonView(season, new Date('2027-04-02T00:00:00Z'))).toMatchObject({ daysLeft: null, pct: 100 })
  })

  it('reads a track it does not know as the first one', () => {
    expect(trackOf(season)).toBe('season-1')
    expect(trackOf({ ...season, track: 'season-9' })).toBe('season-1')
  })
})

describe('SeasonStrip', () => {
  it('shows the badge, name, end, progress and days left', () => {
    app = mount(SeasonStrip, { target: document.body, props: { season, now: new Date('2026-12-29T12:00:00Z') } })
    const strip = document.querySelector('section')
    expect(strip?.getAttribute('aria-label')).toMatch(/^Season 1 · ends /)
    expect(strip?.textContent).toContain('SEASON 1')
    expect(strip?.textContent).toContain('Opening season')
    expect(strip?.textContent).toContain('93')
    expect(strip?.textContent).toContain('days left')
    expect(document.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')).toBe('49')
  })

  it('says Ending soon once the planned end has passed', () => {
    app = mount(SeasonStrip, { target: document.body, props: { season, now: new Date('2027-04-02T00:00:00Z') } })
    expect(document.body.textContent).toContain('Ending soon')
    expect(document.body.textContent).not.toContain('days left')
  })
})

describe('LevelCard', () => {
  it("names the level and XP as this season's with seasons on, and as the total without", () => {
    app = mount(LevelCard, { target: document.body, props: { xp: 5420, title: null, track: 'season-1', seasonal: true } })
    expect(document.body.textContent).toContain('Season level')
    expect(document.body.textContent).toContain('5,420 XP this season')
    void unmount(app)
    app = mount(LevelCard, { target: document.body, props: { xp: 5420, title: null, track: 'season-1' } })
    expect(document.body.textContent).not.toContain('Season level')
    expect(document.body.textContent).toContain('5,420 XP total')
  })
})
