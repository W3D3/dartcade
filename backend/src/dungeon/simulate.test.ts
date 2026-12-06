import { describe, expect, it } from 'vitest'
import { DEFAULT_CONTENT, resolveContent } from '../shared/dungeon/content/overrides.js'
import { SEGMENT_ITEMS } from '../shared/dungeon/content/segmentItems.js'
import { CLASS_IDS, type ClassId } from '../shared/dungeon/content/classes.js'
import { simulate, type SimInput } from './simulate.js'

const base: SimInput = { content: DEFAULT_CONTENT, runs: 20, party: 2, difficulty: 'medium', floors: 5, average: 50, seed: 3 }

describe('simulate', () => {
  it('plays every run to its end and logs the first', () => {
    const r = simulate(base)
    expect(r.runs).toBe(20)
    expect(r.victories).toBeGreaterThanOrEqual(0)
    expect(r.fights).toBeGreaterThan(0)
    expect(r.roundsPerFight).toBeGreaterThan(0)
    expect(r.log[0]).toMatch(/^F1 R1 P1: /)
    expect(r.log.at(-1)).toMatch(/^(Victory|Defeat) after \d+ rooms$/)
  })

  it('is the same for the same seed', () => expect(simulate(base)).toEqual(simulate(base)))

  it('feels the content: a huge rune on every number wins more, in fewer rounds', () => {
    const strong = resolveContent({
      segments: {
        items: { whetstoneRune: { ...SEGMENT_ITEMS.whetstoneRune, effects: [{ effect: 'base_add', value: 200 }] } },
        board: Array.from({ length: 20 }, (_, i) => ({ number: i + 1, item: 'whetstoneRune' })),
      },
    })
    const weak = simulate({ ...base, average: 30, difficulty: 'expert' })
    const boosted = simulate({ ...base, average: 30, difficulty: 'expert', content: strong })
    expect(boosted.victories).toBeGreaterThan(weak.victories)
    expect(boosted.roundsPerFight).toBeLessThan(weak.roundsPerFight)
  })

  it('plays each class to its strength: no class runs away with the act (a 60 average alone, 5 floors)', () => {
    const rate = (c: ClassId) => simulate({ ...base, party: 1, classes: [c], runs: 60, average: 60 }).victories / 60
    const rates = CLASS_IDS.map(rate)
    expect(Math.max(...rates) - Math.min(...rates)).toBeLessThanOrEqual(0.35)
  }, 60_000)
})
