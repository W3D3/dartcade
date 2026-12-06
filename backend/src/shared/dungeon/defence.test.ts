import { DEFAULT_CONTENT } from './content/overrides.js'
import { describe, expect, it } from 'vitest'
import { ENEMIES, ENEMY_IDS, defencesAt } from './content/enemies.js'
import type { Defences } from './content/types.js'
import { defenceMark } from './defence.js'
import type { Hit, Ring } from './hit.js'
import { resolveDart } from './resolve.js'
import type { Hero } from './state.js'

const hitAt = (number: number, ring: Ring, mult: number): Hit => ({ number, ring, score: number * mult })
const HITS: Hit[] = [
  ...Array.from({ length: 20 }, (_, i) => i + 1).flatMap(n => [hitAt(n, 'single', 1), hitAt(n, 'double', 2), hitAt(n, 'treble', 3)]),
  hitAt(25, 'bull', 1),
  hitAt(25, 'bullseye', 2),
  hitAt(0, 'miss', 0),
]

/** What the engine multiplies a bare dart by against an enemy at this HP. */
function engineMult(kind: (typeof ENEMY_IDS)[number], hp: number, hit: Hit): number {
  const maxHp = ENEMIES[kind].hp
  const hero: Hero = { seat: 0, classId: null, healSegment: null, hp: 80, maxHp: 80, block: 0, artifacts: [] }
  const r = resolveDart({
    seat: 0,
    heroes: [hero],
    enemies: [
      {
        uid: 'e0',
        kind,
        hp,
        maxHp,
        power: 1,
        burn: 0,
        chilled: false,
        block: 0,
        stunned: false,
        intent: { kind: 'none', id: 'gatherPower', name: 'Gather Power' },
      },
    ],
    items: [],
    gold: 0,
    content: DEFAULT_CONTENT,
    visit: [hit],
    dealt: [],
  })
  return r.dart.steps.at(-1)!.mult
}

const markOfMult = (m: number) => (m === 0 ? 'immune' : m > 1 ? 'weak' : m < 1 ? 'resist' : null)

describe('defenceMark', () => {
  // Every defence set an enemy can have: its base and each boss phase, at an HP that selects it
  const cases = ENEMY_IDS.flatMap(kind => {
    const entry = ENEMIES[kind]
    const sets: { label: string; hp: number }[] = [{ label: 'base', hp: entry.hp }]
    for (const p of (entry as { phases?: { below: number }[] }).phases ?? []) {
      sets.push({ label: `below ${p.below}`, hp: Math.floor(p.below * entry.hp) })
    }
    return sets.map(s => ({ kind, ...s }))
  })

  it.each(cases)('marks every board spot of the $kind ($label) as the engine damages it', ({ kind, hp }) => {
    const d: Defences = defencesAt({ kind, hp, maxHp: ENEMIES[kind].hp })
    for (const hit of HITS) expect(defenceMark(d, hit), `${kind} ${hit.ring} ${hit.number}`).toBe(markOfMult(engineMult(kind, hp, hit)))
  })

  it('reads the content: the skeleton is weak to doubles and to 19 between its immune 7 and 3, the Slime weak to 19', () => {
    const skeleton = defencesAt({ kind: 'skeleton', hp: 90, maxHp: 90 })
    expect(defenceMark(skeleton, { number: 20, ring: 'double', score: 40 })).toBe('weak')
    expect(defenceMark(skeleton, { number: 7, ring: 'treble', score: 21 })).toBe('immune')
    expect(defenceMark(skeleton, { number: 7, ring: 'double', score: 14 })).toBe('immune')
    expect(defenceMark(skeleton, { number: 20, ring: 'single', score: 20 })).toBeNull()
    expect(defenceMark(skeleton, { number: 19, ring: 'single', score: 19 })).toBe('weak')
    expect(defenceMark(defencesAt({ kind: 'slime', hp: 60, maxHp: 60 }), { number: 19, ring: 'single', score: 19 })).toBe('weak')
  })

  it('follows the Dungeon Warden through its phases', () => {
    const hits: Hit[] = [
      { number: 7, ring: 'single', score: 7 },
      { number: 20, ring: 'single', score: 20 },
      { number: 19, ring: 'treble', score: 57 },
      { number: 19, ring: 'single', score: 19 },
      { number: 25, ring: 'bullseye', score: 50 },
    ]
    const marks = (hp: number) => hits.map(h => defenceMark(defencesAt({ kind: 'dungeonWarden', hp, maxHp: 600 }), h))
    expect(marks(600)).toEqual(['resist', 'resist', null, 'resist', null])
    // 19 between the immune 7 and 3 is weak; on a single the armour's resist cancels it
    expect(marks(400)).toEqual(['immune', 'resist', 'weak', null, null])
    expect(marks(200)).toEqual(['resist', 'resist', null, 'resist', 'weak'])
  })

  it('lets a weakness and a resist on the same spot cancel out', () => {
    expect(
      defenceMark({ weak: [{ ring: 'double' }], resist: [{ number: 20 }], immune: [] }, { number: 20, ring: 'double', score: 40 }),
    ).toBeNull()
  })
})
