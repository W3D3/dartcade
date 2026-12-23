import { describe, expect, it } from 'vitest'
import type { LegRow } from '../db/ranked.js'
import { homeForm } from './homeForm.js'

/** A leg of 15 darts for `points` (a 3-dart average of points / 5). */
const leg = (points: number, extra: Partial<LegRow> = {}): LegRow => ({ darts: 15, points, tries: 0, checkout: null, ...extra })

describe('homeForm', () => {
  it('is empty without legs', () => {
    expect(homeForm([])).toEqual({ legs: 0, average: null, previous: null, checkoutRate: null, bestCheckout: null, blocks: [] })
  })

  it('is empty, legs null, while the legs are still being counted', () => {
    expect(homeForm(null)).toEqual({ legs: null, average: null, previous: null, checkoutRate: null, bestCheckout: null, blocks: [] })
  })

  it('covers the newest 100 legs and compares them with the ones before', () => {
    const legs = [...Array.from({ length: 100 }, () => leg(300)), ...Array.from({ length: 30 }, () => leg(250))]
    const form = homeForm(legs)
    expect(form.legs).toBe(100)
    expect(form.average).toBeCloseTo(60, 10)
    expect(form.previous).toBeCloseTo(50, 10)
    expect(form.blocks).toHaveLength(10)
  })

  it('averages each 10 legs oldest first, the short block being the oldest', () => {
    // Newest first: 10 legs at 400, then 3 older at 200
    const form = homeForm([...Array.from({ length: 10 }, () => leg(400)), ...Array.from({ length: 3 }, () => leg(200))])
    expect(form.legs).toBe(13)
    expect(form.blocks).toEqual([40, 80])
    expect(form.previous).toBeNull()
  })

  it('counts checkouts per dart at a finish, and the highest checkout', () => {
    const form = homeForm([leg(300, { tries: 3, checkout: 40 }), leg(300, { tries: 2, checkout: 121 }), leg(300, { tries: 5 })])
    expect(form.checkoutRate).toBeCloseTo(0.2, 10)
    expect(form.bestCheckout).toBe(121)
  })
})
