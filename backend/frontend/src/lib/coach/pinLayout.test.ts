import { describe, expect, it } from 'vitest'
import { PIN, type Box } from './boardMarks'
import { boxesOverlap, DEFAULT_LAYOUT, layoutTags, type LayoutConfig, type PinIn } from './pinLayout'

const r = DEFAULT_LAYOUT.pinRadius
const pinBox = (p: { x: number; y: number }): Box => ({ x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r })

/** No tag covers a pin, another tag or anything in `avoid` */
function expectClear(pins: PinIn[], out: ReturnType<typeof layoutTags>, avoid: Box[] = []) {
  expect(out).toHaveLength(pins.length)
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) expect(boxesOverlap(out[i].tag, out[j].tag)).toBe(false)
    for (const p of pins) expect(boxesOverlap(out[i].tag, pinBox(p))).toBe(false)
    for (const a of avoid) expect(boxesOverlap(out[i].tag, a)).toBe(false)
  }
}

const T20 = (n: number) => Array.from({ length: n }, () => ({ x: 0, y: -103, name: 'T20' }))

describe('layoutTags', () => {
  it('keeps the usual spot, up and right, when it is free, with no leader line', () => {
    const [t] = layoutTags([{ x: 0, y: 0, name: 'T20' }])
    expect(t.tag.x).toBeGreaterThan(0)
    expect(t.tag.y + t.tag.h).toBeLessThan(0)
    expect(t.lead).toBeNull()
  })
  it('separates a tight treble 20 group by its tags', () => {
    const pins = [
      { x: 0, y: -103, name: 'T20' },
      { x: 4, y: -101, name: 'T20' },
      { x: -3, y: -106, name: 'S20' },
    ]
    expectClear(pins, layoutTags(pins))
  })
  it('staggers the tags of darts stacked on one spot, joining the moved ones to their pin', () => {
    const pins = T20(9)
    const out = layoutTags(pins)
    expectClear(pins, out)
    expect(out.some(t => t.lead)).toBe(true)
  })
  it('ends a leader line on its tag', () => {
    for (const t of layoutTags(T20(4))) {
      if (!t.lead) continue
      expect(t.lead.x).toBeGreaterThanOrEqual(t.tag.x)
      expect(t.lead.x).toBeLessThanOrEqual(t.tag.x + t.tag.w)
      expect(t.lead.y).toBeGreaterThanOrEqual(t.tag.y)
      expect(t.lead.y).toBeLessThanOrEqual(t.tag.y + t.tag.h)
    }
  })
  it('keeps tags off the miss labels', () => {
    const avoid = [{ x: 10, y: -150, w: 60, h: 26 }]
    const pins = [
      { x: 0, y: -110, name: 'S20' },
      { x: 10, y: -100, name: 'T20' },
    ]
    expectClear(pins, layoutTags(pins, { avoid }), avoid)
  })
  it('puts a tag left of a pin when the right has no room inside the view', () => {
    const x = DEFAULT_LAYOUT.view - 2 * r
    const [t] = layoutTags([{ x, y: 0, name: 'T3' }])
    expect(t.tag.x + t.tag.w).toBeLessThan(x)
  })
  it('lets the selected dart pick its spot first', () => {
    const pins = [
      { x: 0, y: -100, name: 'S5' },
      { x: 4, y: -100, name: 'S1' },
    ]
    const usual = layoutTags(pins, { first: 1 })[1].tag
    expect(usual.x).toBeGreaterThan(4)
    expect(usual.y + usual.h).toBeLessThan(-100)
  })
  it('follows the config it is given', () => {
    const wide: LayoutConfig = { ...DEFAULT_LAYOUT, gap: DEFAULT_LAYOUT.gap + 40 }
    const [a] = layoutTags([{ x: 0, y: 0, name: 'T20' }])
    const [b] = layoutTags([{ x: 0, y: 0, name: 'T20' }], { config: wide })
    expect(b.tag.x - a.tag.x).toBe(40)
    expect(PIN.selectedRadius).toBe(DEFAULT_LAYOUT.pinRadius)
  })
})
