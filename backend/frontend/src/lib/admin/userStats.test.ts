import { describe, it, expect } from 'vitest'
import { statsGranularity, statsRangeLabel, totalsPerDay } from './userStats'

describe('totalsPerDay', () => {
  it('adds each day onto the accounts from before, ending on the UTC day of the answer', () => {
    const points = totalsPerDay({ before: 10, perDay: [2, 0, 3] }, '2026-12-21T23:30:00.000Z')
    expect(points.map(p => p.total)).toEqual([12, 12, 15])
    expect(points.map(p => p.day.toISOString().slice(0, 10))).toEqual(['2026-12-19', '2026-12-20', '2026-12-21'])
  })
})

describe('ranges', () => {
  it('name themselves and bucket the bars coarser as they grow', () => {
    expect([30, 90, 365, 0].map(r => statsRangeLabel(r as 30))).toEqual(['30 days', '90 days', '1 year', 'All time'])
    expect([30, 90, 365, 0].map(r => statsGranularity(r as 30))).toEqual(['day', 'day', 'week', 'month'])
  })
})
