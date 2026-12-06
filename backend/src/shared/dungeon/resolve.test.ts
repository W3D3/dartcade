import { DEFAULT_CONTENT, type DungeonContent } from './content/overrides.js'
import type { SegmentItemDef } from './content/segmentItems.js'
import { describe, expect, it } from 'vitest'
import type { ArtifactId } from './content/artifacts.js'
import { CLASSES, type ClassId } from './content/classes.js'
import type { EnemyId } from './content/enemies.js'
import type { Hit } from './hit.js'
import { resolveVisit, type VisitInput } from './resolve.js'
import type { Enemy, Hero, PlacedItem } from './state.js'

const S = (n: number): Hit => ({ number: n, ring: 'single', score: n })
const D = (n: number): Hit => ({ number: n, ring: 'double', score: 2 * n })
const T = (n: number): Hit => ({ number: n, ring: 'treble', score: 3 * n })
const MISS: Hit = { number: 0, ring: 'miss', score: 0 }

const hero = (over: Partial<Hero> = {}): Hero => ({
  seat: 0,
  classId: null,
  healSegment: null,
  hp: 80,
  maxHp: 80,
  block: 0,
  artifacts: [],
  ...over,
})
const enemy = (kind: EnemyId, hp: number, uid = 'e0', block = 0): Enemy => ({
  uid,
  kind,
  hp,
  maxHp: hp,
  burn: 0,
  power: 1,
  chilled: false,
  block,
  stunned: false,
  intent: { kind: 'none', id: 'gatherPower', name: 'Gather Power' },
})

function run(
  visit: Hit[],
  opts: {
    artifacts?: ArtifactId[]
    classId?: ClassId
    enemies?: Enemy[]
    items?: PlacedItem[]
    heroes?: Hero[]
    healSegment?: number
    content?: DungeonContent
  } = {},
) {
  // A hero with a class carries its class artifact first, as a run gives it
  const own = opts.classId ? [CLASSES[opts.classId].artifact] : []
  const me = hero({ artifacts: [...own, ...(opts.artifacts ?? [])], classId: opts.classId ?? null, healSegment: opts.healSegment ?? null })
  const input: VisitInput = {
    seat: 0,
    visit,
    heroes: opts.heroes ?? [me],
    enemies: opts.enemies ?? [enemy('armoredKnight', 1000)],
    items: opts.items ?? [],
    gold: 0,
    content: opts.content ?? DEFAULT_CONTENT,
  }
  return resolveVisit(input)
}

// The Armored Knight is weak to trebles and resists singles; doubles hit it plainly
const plain = () => [enemy('skeleton', 1000)]

describe('resolveVisit', () => {
  it('damage is the board score without effects, and the trace starts each dart with its base', () => {
    const r = run([S(20), S(1), MISS], { enemies: [enemy('slime', 1000)] })
    // 20 is resisted by the Slime (half), 1 is plain, a miss deals nothing
    expect(r.trace.darts.map(d => d.damage)).toEqual([10, 1, 0])
    expect(r.trace.darts[0].steps).toEqual([
      { source: 'dart', id: null, effect: 'base_add', value: 20, base: 20, mult: 1, target: 'e0' },
      { source: 'resist', id: 'slime', effect: 'mult_mul', value: 0.5, base: 20, mult: 0.5, target: 'e0' },
    ])
    expect(r.trace.total).toBe(11)
  })

  it('weakness doubles, immunity stops a dart', () => {
    const r = run([D(20), S(7)], { enemies: [enemy('skeleton', 1000)] })
    expect(r.trace.darts.map(d => d.damage)).toEqual([80, 0])
    expect(r.trace.darts[1].steps.at(-1)).toMatchObject({ source: 'immune', mult: 0 })
  })

  it('a kill retargets the next dart and overkill is wasted', () => {
    const r = run([D(18), D(18)], { enemies: [enemy('slime', 10, 'e0'), enemy('slime', 100, 'e1')] })
    expect(r.trace.darts.map(d => [d.target, d.damage, d.killed])).toEqual([
      ['e0', 36, true],
      ['e1', 36, false],
    ])
    expect(r.enemies.map(e => e.hp)).toEqual([0, 64])
    expect(r.trace.enemies).toEqual([
      { uid: 'e0', hpBefore: 10, hpAfter: 0 },
      { uid: 'e1', hpBefore: 100, hpAfter: 64 },
    ])
  })

  it('an extra hit never spills onto the next enemy once its own target fell', () => {
    const two = () => [enemy('slime', 10, 'e0'), enemy('slime', 100, 'e1')]
    // The third dart kills e0; the Sword's repeat and the Buckler's bonus belong to e0 and are wasted
    const sword = run([D(20), D(20), D(20)], {
      artifacts: ['piercingSword'],
      enemies: [enemy('slime', 90, 'e0'), enemy('slime', 100, 'e1')],
    })
    expect(sword.enemies.map(e => e.hp)).toEqual([0, 100])
    const buckler = run([D(1), D(1), D(10)], { artifacts: ['twinBuckler', 'spikedBuckler'], enemies: two() })
    expect(buckler.enemies.map(e => e.hp)).toEqual([0, 100])
  })

  it('ends the visit once the last enemy fell: later darts fire nothing, the after-visit hooks see the darts thrown', () => {
    // The second S5 would give the Stone Wall's block and the Healer's heal; the game never takes it
    const r = run([D(20), S(5), S(5)], {
      enemies: [enemy('slime', 5)],
      items: [{ number: 5, item: 'stoneWall' }],
      heroes: [hero({ classId: 'healer', healSegment: 5, hp: 50, artifacts: ['spikedBuckler'] })],
    })
    expect(r.trace.darts).toHaveLength(1)
    expect(r.heroes[0]).toMatchObject({ block: 0, hp: 50 })
    expect(r.blocked).toBe(0)
    expect(r.trace.afterVisit).toEqual([])
  })

  it('never lets an item push a dart below 0 damage, so it never heals the enemy', () => {
    const curse = { name: 'Curse', rarity: 'common', rings: [], effects: [{ effect: 'base_add', value: -100 }] } satisfies SegmentItemDef
    const content: DungeonContent = { ...DEFAULT_CONTENT, items: { ...DEFAULT_CONTENT.items, curse } }
    const r = run([S(20)], { items: [{ number: 20, item: 'curse' }], enemies: plain(), content })
    expect(r.trace.darts[0].damage).toBe(0)
    expect(r.enemies[0].hp).toBe(1000)
    expect(r.trace.total).toBe(0)
  })

  it('fires segment items, then the artifacts in the order owned (the class artifact first), then the defences', () => {
    const r = run([T(20), T(20), T(20)], {
      artifacts: ['piercingSword', 'pinCushion'],
      classId: 'mage',
      items: [{ number: 20, item: 'whetstoneRune' }],
      enemies: [enemy('armoredKnight', 10000)],
    })
    const third = r.trace.darts[2].steps.map(s => [s.source, s.id, s.effect, s.value, s.base, s.mult])
    expect(third).toEqual([
      ['dart', null, 'base_add', 60, 60, 1],
      ['segment', 'whetstoneRune', 'base_add', 10, 70, 1],
      ['artifact', 'chainTome', 'mult_mul', 3, 70, 3],
      ['artifact', 'piercingSword', 'mult_mul', 2, 70, 6],
      ['artifact', 'pinCushion', 'base_add', 10, 80, 6],
      ['weakness', 'armoredKnight', 'mult_mul', 2, 80, 12],
      // After its damage, Piercing Sword repeats the first two darts' (420 and 480)
      ['artifact', 'piercingSword', 'damage', 900, 80, 12],
    ])
    expect(r.trace.darts[2].damage).toBe(960)
    // The first dart has no previous one: no Pin Cushion
    expect(r.trace.darts[0].steps.some(s => s.id === 'pinCushion')).toBe(false)
  })

  it('Pin Cushion needs the same number as the dart before', () => {
    const r = run([S(20), S(20), S(18)], { artifacts: ['pinCushion'], enemies: plain() })
    expect(r.trace.darts.map(d => d.damage)).toEqual([20, 30, 18])
  })

  it('Piercing Sword doubles the visit at its third dart when all three share a number', () => {
    const r = run([S(20), D(20), T(20)], { artifacts: ['piercingSword'], enemies: plain() })
    // The first two can't know yet; the third deals double and repeats them: the visit's damage doubled
    expect(r.trace.darts.map(d => d.damage)).toEqual([20, 80, 120])
    expect(r.trace.darts[2].steps.at(-1)).toMatchObject({ id: 'piercingSword', effect: 'damage', value: 100, target: 'e0' })
    expect(r.trace.total).toBe(2 * (20 + 80 + 60))
    expect(run([S(20), S(18), S(20)], { artifacts: ['piercingSword'], enemies: plain() }).trace.total).toBe(58)
    expect(run([S(20), S(20)], { artifacts: ['piercingSword'], enemies: plain() }).trace.total).toBe(40)
    expect(run([MISS, MISS, MISS], { artifacts: ['piercingSword'], enemies: plain() }).trace.total).toBe(0)
  })

  it('Twin Buckler blocks on doubles; Spiked Buckler hits the front enemy with the block after the visit', () => {
    const r = run([D(1), D(1), S(1)], { artifacts: ['twinBuckler', 'spikedBuckler'], enemies: plain() })
    expect(r.heroes[0].block).toBe(16)
    expect(r.trace.afterVisit).toEqual([
      { source: 'afterVisit', id: 'spikedBuckler', effect: 'damage', value: 16, base: 0, mult: 1, target: 'e0' },
    ])
    expect(r.trace.total).toBe(4 + 4 + 1 + 16)
  })

  it('Tinderbox burns the target on a treble', () => {
    const r = run([T(1), T(1), S(1)], { artifacts: ['tinderbox'], enemies: plain() })
    expect(r.enemies[0].burn).toBe(20)
    expect(r.trace.darts[0].steps.find(s => s.effect === 'burn')).toMatchObject({ id: 'tinderbox', value: 10, target: 'e0' })
  })

  it('Frostbite Dagger chills on a double and shatters a chilled enemy with a treble', () => {
    const r = run([D(1), T(1), T(1)], { artifacts: ['frostbiteDagger'], enemies: plain() })
    expect(r.enemies[0].chilled).toBe(true)
    expect(r.trace.darts[0].steps.find(s => s.effect === 'chill')).toMatchObject({ id: 'frostbiteDagger', target: 'e0' })
    // The Skeleton is weak to doubles; each treble after the chill deals x2
    expect(r.trace.darts.map(d => d.damage)).toEqual([4, 6, 6])
    expect(run([T(1)], { artifacts: ['frostbiteDagger'], enemies: plain() }).trace.darts[0].damage).toBe(3)
  })

  it('records each status a dart applies, to which enemy and from what, once per application', () => {
    const r = run([T(1), S(1), T(1)], { artifacts: ['tinderbox'], enemies: plain() })
    const applied = r.trace.darts.map(d => d.steps.filter(s => s.effect === 'burn').map(s => [s.id, s.target, s.value]))
    expect(applied).toEqual([[['tinderbox', 'e0', 10]], [], [['tinderbox', 'e0', 10]]])
  })

  it('the Mage (Chain Tome) hits a treble x2 and chains it whole to a second enemy, x3 against a lone one', () => {
    const r = run([T(10)], { classId: 'mage', enemies: [enemy('skeleton', 500, 'e0'), enemy('skeleton', 500, 'e1')] })
    expect(r.enemies.map(e => e.hp)).toEqual([440, 440])
    expect(r.trace.total).toBe(120)
    expect(run([T(10)], { classId: 'mage', enemies: [enemy('skeleton', 500)] }).enemies[0]).toMatchObject({ hp: 410, burn: 0 })
  })

  it("the Archer (Hunter's Quiver) hits the bull x2 and every single +10", () => {
    const bull = { number: 25, ring: 'bull', score: 25 } as const
    expect(run([S(10), bull, D(10)], { classId: 'archer', enemies: [enemy('slime', 1000)] }).trace.darts.map(d => d.damage)).toEqual([
      20, 50, 20,
    ])
  })

  it('the Brawler (Iron Knuckles) hits a single +5, then x1.5', () => {
    expect(run([S(20), T(20)], { classId: 'brawler', enemies: plain() }).trace.darts.map(d => d.damage)).toEqual([37, 60])
  })

  it('the Guardian (Tower Shield) gives every living hero 2 block for every dart that scores, 5 for a treble', () => {
    const heroes = [hero({ classId: 'guardian', artifacts: ['towerShield'] }), hero({ seat: 1 }), hero({ seat: 2, hp: 0 })]
    expect(run([S(5), MISS, T(20)], { heroes, enemies: plain() }).heroes.map(h => h.block)).toEqual([7, 7, 0])
  })

  it('the Healer (Prayer Beads) hits its number x2 and heals the living party 2, a treble 5, capped at max HP', () => {
    const heroes = [
      hero({ classId: 'healer', artifacts: ['prayerBeads'], healSegment: 6, hp: 50 }),
      hero({ seat: 1, hp: 79 }),
      hero({ seat: 2, hp: 0 }),
    ]
    const r = run([S(6), T(6), S(5)], { heroes, enemies: plain() })
    expect(r.heroes.map(h => h.hp)).toEqual([57, 80, 0])
    expect(r.trace.darts.map(d => d.damage)).toEqual([12, 36, 5])
  })

  it('the new artifacts: Health Potion, Rune Coin, Magic Ring, Bomb, Mana Potion, Crystal Ball', () => {
    const bull = { number: 25, ring: 'bull', score: 25 } as const
    const potion = run([bull], { heroes: [hero({ artifacts: ['healthPotion'], hp: 50 })], enemies: plain() })
    expect(potion.heroes[0].hp).toBe(60)
    expect(run([T(10), S(10)], { artifacts: ['runeCoin'], enemies: plain() }).gold).toBe(5)
    expect(run([bull], { artifacts: ['magicRing'], enemies: plain() }).trace.darts[0].damage).toBe(50)
    const bomb = run([T(10)], { artifacts: ['bomb'], enemies: [enemy('skeleton', 500, 'e0'), enemy('skeleton', 500, 'e1')] })
    expect(bomb.enemies.map(e => e.hp)).toEqual([470, 490])
    expect(run([S(1), S(2), S(4)], { artifacts: ['manaPotion'], enemies: plain() }).trace.darts.map(d => d.damage)).toEqual([1, 2, 8])
    expect(run([S(1), S(1), S(4)], { artifacts: ['manaPotion'], enemies: plain() }).trace.darts.map(d => d.damage)).toEqual([1, 1, 4])
    expect(run([S(1), S(2)], { artifacts: ['crystalBall'], enemies: plain() }).trace.darts.map(d => d.damage)).toEqual([16, 2])
  })

  it('a segment item fires for the number only', () => {
    const r = run([S(5), S(6)], { items: [{ number: 5, item: 'stoneWall' }], enemies: plain() })
    expect(r.heroes[0].block).toBe(5)
  })

  it('a boss changes its defences by phase', () => {
    // Below a third of its HP the Warden is weak to the bull
    const r = run([{ number: 25, ring: 'bull', score: 25 }], { enemies: [{ ...enemy('dungeonWarden', 600), hp: 150 }] })
    expect(r.trace.darts[0].damage).toBe(50)
    const armoured = run([S(20)], { enemies: [enemy('dungeonWarden', 600)] })
    expect(armoured.trace.darts[0].damage).toBe(10)
    // Below two thirds 19 is weak between the immune 7 and 3
    const cracked = run([T(19), S(7)], { enemies: [{ ...enemy('dungeonWarden', 600), hp: 350 }] })
    expect(cracked.trace.darts.map(d => d.damage)).toEqual([114, 0])
  })

  it('the Clockmaster takes double on its clock number, nothing beside it, plain damage elsewhere, all before the clock moves', () => {
    const clockmaster = () => [{ ...enemy('clockmaster', 1000), clock: { at: 1, streak: 0 } }]
    const r = run([T(1), S(20), S(5)], { enemies: clockmaster() })
    // T1 is weak (6), then the clock stands on 4: 20 and 5 are both plain now
    expect(r.trace.darts.map(d => d.damage)).toEqual([6, 20, 5])
    expect(r.trace.darts.map(d => d.clock)).toEqual([
      { before: { at: 1, streak: 0 }, after: { at: 4, streak: 1 }, stun: false },
      { before: { at: 4, streak: 1 }, after: { at: 4, streak: 0 }, stun: false },
      { before: { at: 4, streak: 0 }, after: { at: 4, streak: 0 }, stun: false },
    ])
    // On the 1, its neighbours 20 and 18 are immune
    expect(run([T(20), D(18), S(12)], { enemies: clockmaster() }).trace.darts.map(d => d.damage)).toEqual([0, 0, 12])
  })

  it('three clock hits in a row stun the Clockmaster; a dart off the clock starts the streak over', () => {
    const r = run([S(1), D(2), S(4)], { enemies: [{ ...enemy('clockmaster', 1000), clock: { at: 1, streak: 0 } }] })
    expect(r.enemies[0]).toMatchObject({ stunned: true, clock: { at: 5, streak: 0 } })
    expect(r.trace.darts.map(d => d.clock?.stun)).toEqual([false, false, true])
    // The streak carries over from the hero before (same round)
    const carried = run([S(3)], { enemies: [{ ...enemy('clockmaster', 1000), clock: { at: 3, streak: 2 } }] })
    expect(carried.enemies[0].stunned).toBe(true)
    // Stunned already, a second streak stuns no more
    const again = run([S(3)], { enemies: [{ ...enemy('clockmaster', 1000), stunned: true, clock: { at: 3, streak: 2 } }] })
    expect(again.trace.darts[0].clock?.stun).toBe(false)
    expect(again.enemies[0].stunned).toBe(true)
    const broken = run([S(1), S(9), S(2)], { enemies: [{ ...enemy('clockmaster', 1000), clock: { at: 1, streak: 1 } }] })
    expect(broken.enemies[0]).toMatchObject({ stunned: false, clock: { at: 3, streak: 1 } })
  })

  it('other enemies have no clock', () => {
    expect(run([S(1)], { enemies: plain() }).trace.darts[0].clock).toBeNull()
  })

  it('leaves its input untouched', () => {
    const enemies = plain()
    const heroes = [hero({ artifacts: ['twinBuckler'] })]
    run([D(20)], { enemies, heroes })
    expect(enemies[0].hp).toBe(1000)
    expect(heroes[0].block).toBe(0)
  })
})
