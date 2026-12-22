import { describe, expect, it } from 'vitest'
import {
  autoFill,
  clearStreak,
  slotEndsAt,
  slotKeys,
  slotStartAt,
  slotStarted,
  tooRecent,
  validStart,
  type SlotKey,
} from './missionSets.js'

describe('mission set slots', () => {
  // 2026-11-20 23:30 UTC: already Saturday the 21st in Vienna (UTC+1), still Friday in UTC
  const at = new Date('2026-11-20T23:30:00Z')

  it('goes live at the player’s own midnight, or at midnight UTC', () => {
    expect(slotStartAt('daily', 'local', at, 'Europe/Vienna')).toBe('2026-11-21')
    expect(slotStartAt('daily', 'utc', at, 'Europe/Vienna')).toBe('2026-11-20')
    expect(slotStartAt('daily', 'local', at, null)).toBe('2026-11-20')
    expect(slotStartAt('weekly', 'local', at, 'Europe/Vienna')).toBe('2026-11-16')
    expect(slotEndsAt('daily', 'local', '2026-11-21', 'Europe/Vienna').toISOString()).toBe('2026-11-21T23:00:00.000Z')
    expect(slotEndsAt('weekly', 'utc', '2026-11-16', 'Europe/Vienna').toISOString()).toBe('2026-11-23T00:00:00.000Z')
  })

  it('is locked once it is live in the earliest time zone (UTC+14)', () => {
    expect(slotStarted('2026-11-21', new Date('2026-11-20T09:59:59Z'))).toBe(false)
    expect(slotStarted('2026-11-21', new Date('2026-11-20T10:00:00Z'))).toBe(true)
  })

  it('starts a week on a Monday only', () => {
    expect(validStart('weekly', '2026-11-16')).toBe(true)
    expect(validStart('weekly', '2026-11-17')).toBe(false)
    expect(validStart('daily', '2026-11-17')).toBe(true)
  })

  it('keeps a mission 30 days from its other slots, either way', () => {
    expect(tooRecent('2026-11-21', ['2026-10-23'])).toBe(true)
    expect(tooRecent('2026-11-21', ['2026-10-22'])).toBe(false)
    expect(tooRecent('2026-11-21', ['2026-12-20'])).toBe(true)
    expect(tooRecent('2026-11-21', [])).toBe(false)
  })

  it('lists three slots a day and three a week for each Monday', () => {
    const keys = slotKeys('2026-11-16', '2026-11-22')
    expect(keys.filter(k => k.period === 'daily')).toHaveLength(21)
    expect(keys.filter(k => k.period === 'weekly').map(k => k.startsOn)).toEqual(['2026-11-16', '2026-11-16', '2026-11-16'])
  })
})

describe('clearStreak', () => {
  it('counts the days in a row ending today, or yesterday while today is open', () => {
    expect(clearStreak(['2026-11-21', '2026-11-20', '2026-11-19', '2026-11-17'], '2026-11-21')).toBe(3)
    expect(clearStreak(['2026-11-20', '2026-11-19'], '2026-11-21')).toBe(2)
    expect(clearStreak(['2026-11-19'], '2026-11-21')).toBe(0)
    expect(clearStreak([], '2026-11-21')).toBe(0)
  })
})

describe('autoFill', () => {
  const key = (startsOn: string, difficulty: SlotKey['difficulty'] = 'easy'): SlotKey => ({ period: 'daily', difficulty, startsOn })

  it('picks the most played mission of the slot’s difficulty that isn’t too recent', () => {
    const picks = autoFill(
      [key('2026-11-21'), key('2026-11-21', 'hard')],
      [
        { id: 'popular', difficulty: 'easy', plays: 50, dates: ['2026-11-01'] },
        { id: 'quiet', difficulty: 'easy', plays: 2, dates: [] },
        { id: 'hard', difficulty: 'hard', plays: 1, dates: [] },
        { id: 'expert', difficulty: 'expert', plays: 99, dates: [] },
      ],
    )
    expect(picks.map(p => p.missionId)).toEqual(['quiet', 'hard'])
  })

  it('counts its own picks for the repeat rule and leaves a slot empty when nothing fits', () => {
    const picks = autoFill([key('2026-11-22'), key('2026-11-21')], [{ id: 'only', difficulty: 'easy', plays: 1, dates: [] }])
    expect(picks).toEqual([{ key: key('2026-11-21'), missionId: 'only' }])
  })
})
