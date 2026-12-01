import { describe, expect, it } from 'vitest'
import { render } from 'svelte/server'
import DamageFire from '$lib/components/dungeon/DamageFire.svelte'

// The Final damage card's fire, copied from the Fire levels artboard: one level's flames at a time,
// moving unless reduced motion asks for a still frame
describe('DamageFire', () => {
  const html = (level: 1 | 2 | 3, layer: 'back' | 'wash' | 'front', still = false) =>
    render(DamageFire, { props: { level, layer, still } }).body

  it("draws the level's own flames: two shapes at level 1, three from level 2", () => {
    expect(html(1, 'back')).toContain('id="bzB1"')
    expect(html(1, 'back')).not.toContain('bzB2')
    expect(html(1, 'back').match(/<path/g)).toHaveLength(2)
    expect(html(3, 'back').match(/<path/g)).toHaveLength(3)
    expect(html(3, 'back')).toContain('id="bzA3"')
  })

  it('burns hotter inside the card and throws more embers at each level', () => {
    expect(html(1, 'wash')).toContain('rgba(255,90,31,0.50)')
    expect(html(3, 'wash')).toContain('rgba(255,90,31,0.80)')
    const embers = (level: 1 | 2 | 3) => html(level, 'front').match(/dg-fire-ember/g)?.length
    expect([1, 2, 3].map(l => embers(l as 1 | 2 | 3))).toEqual([3, 6, 12])
  })

  it('grows in, flickers and throws embers; a still frame does none of it', () => {
    expect(html(2, 'back')).toContain('dg-fire-grow')
    expect(html(2, 'back')).toContain('<animate')
    const still = html(2, 'back', true)
    expect(still).toContain('dg-fire-still')
    expect(still).not.toContain('<animate')
    expect(still.match(/<path/g)).toHaveLength(3)
    expect(html(2, 'front', true)).not.toContain('dg-fire-ember')
  })
})
