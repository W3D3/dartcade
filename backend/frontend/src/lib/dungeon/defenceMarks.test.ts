import { describe, expect, it } from 'vitest'
import { defenceRegions, markOutlines } from './defenceMarks'

const pieces = (d: string) => d.split('M').filter(Boolean)

describe('markOutlines', () => {
  it('draws a wire two strong neighbours share once', () => {
    const regions = defenceRegions({ weak: [], resist: [{ ring: 'single' }], immune: [] })
    const [o] = markOutlines(regions)
    // two single beds a number, 20 numbers: 20 wires and 40 arcs a bed, where each number alone would draw 4 edges a bed
    expect(pieces(o.d)).toHaveLength(2 * (20 + 40))
    expect(new Set(pieces(o.d)).size).toBe(pieces(o.d).length)
  })

  it('gives the wire between a weak and a strong number to the weak one, once', () => {
    const regions = defenceRegions({ weak: [{ number: 20 }], resist: [{ number: 1 }], immune: [] })
    const outlines = markOutlines(regions)
    expect(outlines.map(o => o.mark)).toEqual(['weak', 'resist'])
    const [weak, resist] = outlines.map(o => pieces(o.d))
    expect(resist.filter(p => weak.includes(p))).toEqual([])
    // four beds of four edges, less the three arcs a number's own beds share; the 1 also gives up its four wires to the 20
    expect(weak).toHaveLength(16 - 3)
    expect(resist).toHaveLength(16 - 3 - 4)
  })

  it('outlines the bull with the arcs the inner singles share', () => {
    const regions = defenceRegions({ weak: [{ ring: 'bull' }], resist: [], immune: [] })
    const [o] = markOutlines(regions)
    expect(o.mark).toBe('weak')
    expect(pieces(o.d)).toHaveLength(40)
  })
})
