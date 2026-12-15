import { describe, expect, it } from 'vitest'
import { modeHref, periodOf } from '$lib/stats/modes'

describe('modeHref', () => {
  it('keeps the range on X01’s page, leaving its default out', () => {
    expect(modeHref('x01', 'legs50')).toBe('#/stats')
    expect(modeHref('x01', 'legs20')).toBe('#/stats?range=legs20')
    expect(modeHref('x01', 'days30')).toBe('#/stats?range=days30')
  })

  it('keeps only a period on another mode’s page', () => {
    expect(modeHref('cricket', 'days30')).toBe('#/stats/cricket')
    expect(modeHref('cricket', 'days90')).toBe('#/stats/cricket?range=days90')
    expect(modeHref('cricket', 'legs100')).toBe('#/stats/cricket')
  })
})

describe('periodOf', () => {
  it('counts a range of legs over all time', () => {
    expect(periodOf('legs20')).toBe('all')
    expect(periodOf('days90')).toBe('days90')
  })
})
