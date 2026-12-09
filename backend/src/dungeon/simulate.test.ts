import { describe, expect, it } from 'vitest'
import { DEFAULT_CONTENT, resolveContent } from '../shared/dungeon/content/overrides.js'
import { SEGMENT_ITEMS } from '../shared/dungeon/content/segmentItems.js'
import { CLASS_IDS, type ClassId } from '../shared/dungeon/content/classes.js'
import { ENCOUNTERS, type BattleRoom } from '../shared/dungeon/content/rooms.js'
import { seededRng } from '../shared/rng.js'
import { playFight, simulate, type SimInput } from './simulate.js'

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

  it('plays a Clockmaster fight the same from the same seed', () => {
    const fight = () => playFight({ ...base, party: 1, classes: ['archer'] }, 'elite', ['clockmaster'], 3, seededRng(11))
    expect(fight()).toEqual(fight())
  })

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
    expect(Math.max(...rates) - Math.min(...rates)).toBeLessThanOrEqual(0.2)
  }, 60_000)

  it('ranks the tiers: an elite costs more HP than any regular fight on its floor, the boss more than any elite', () => {
    // HP a fresh hero loses to each encounter of the room's pool on `floor`, mean over the classes
    const costs = (room: BattleRoom, floor: number) =>
      (ENCOUNTERS[room].filter(b => floor >= b.from).at(-1)?.pool ?? []).map(encounter => {
        const rng = seededRng(7)
        const lost = CLASS_IDS.flatMap(c =>
          Array.from(
            { length: 30 },
            () => playFight({ ...base, party: 1, floors: 9, average: 60, classes: [c] }, room, encounter, floor, rng).hpLost,
          ),
        )
        return lost.reduce((n, x) => n + x, 0) / lost.length
      })
    const fights = costs('fight', 7)
    const elites = costs('elite', 7)
    const boss = costs('boss', 9)
    expect(Math.min(...elites)).toBeGreaterThan(Math.max(...fights))
    expect(Math.min(...boss)).toBeGreaterThan(Math.max(...elites))
  }, 60_000)

  it('gives a granted artifact only to a first hero who lacks it: the Brawler keeps one Iron Knuckles', () => {
    const input = { ...base, runs: 3, party: 1 }
    expect(simulate({ ...input, grant: 'ironKnuckles' })).toEqual(simulate(input))
  })
})
