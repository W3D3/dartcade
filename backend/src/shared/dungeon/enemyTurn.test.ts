import { DEFAULT_CONTENT } from './content/overrides.js'
import { describe, expect, it } from 'vitest'
import { ENEMIES, type EnemyId } from './content/enemies.js'
import type { Intent, Rhythm } from './content/types.js'
import { enemyTurn, intentValue, intentView, planIntent, telegraphOf } from './enemyTurn.js'
import { resolveVisit } from './resolve.js'
import { DUNGEON_RULES } from './rules.js'
import type { Enemy, Hero } from './state.js'
import { drawFrom, seededRng } from '../rng.js'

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
const enemy = (kind: EnemyId, over: Partial<Enemy> = {}): Enemy => ({
  uid: 'e0',
  kind,
  hp: 50,
  maxHp: 50,
  power: 1,
  burn: 0,
  chilled: false,
  block: 0,
  stunned: false,
  intent: planIntent(kind, 1, 0, seededRng(1)),
  ...over,
})
const warden = ENEMIES.dungeonWarden.pattern satisfies Rhythm
const move = (id: string): Intent => {
  const found = warden.moves.find(m => m.intent.id === id)
  if (!found) throw new Error(id)
  return found.intent
}
// The Warden at its base HP, so block and summons are the content's own numbers
const boss = (intent: Intent, over: Partial<Enemy> = {}) => enemy('dungeonWarden', { hp: 300, maxHp: 300, intent, ...over })
const turn = (heroes: Hero[], enemies: Enemy[], round = 1, seed = 1) => enemyTurn(heroes, enemies, round, DUNGEON_RULES, seededRng(seed))

describe('enemyTurn', () => {
  it('an attack hits every living hero, block first, and block resets after', () => {
    const r = turn([hero({ block: 5 }), hero({ seat: 1 }), hero({ seat: 2, hp: 0 })], [enemy('skeleton')])
    expect(r.heroes.map(h => [h.hp, h.block])).toEqual([
      [75, 0],
      [70, 0],
      [0, 0],
    ])
    expect(r.log.actions[0].name).toBe('Bone Slash')
    expect(r.log.actions[0].hits).toEqual([
      { seat: 0, blocked: 5, damage: 5 },
      { seat: 1, blocked: 0, damage: 10 },
    ])
  })

  it('a Ghost ignores block, and what is left of it is lost at the end of the round', () => {
    const r = turn([hero({ block: 20, classId: 'guardian' })], [enemy('ghost')])
    expect(r.heroes[0]).toMatchObject({ hp: 70, block: 0 })
  })

  it('hits as hard as its power, to the nearest 5; Chill cuts the attack once, Burn ticks', () => {
    expect(intentValue(enemy('skeleton').intent, enemy('skeleton', { power: 1.3 }), DUNGEON_RULES)).toBe(15)
    const chilled = enemy('skeleton', { chilled: true, burn: 12, power: 1.3 })
    expect(intentValue(chilled.intent, chilled, DUNGEON_RULES)).toBe(5)
    const r = turn([hero()], [chilled])
    expect(r.heroes[0].hp).toBe(75)
    expect(r.enemies[0]).toMatchObject({ hp: 38, chilled: false })
    expect(r.log.burns).toEqual([{ uid: 'e0', damage: 12 }])
  })

  it('the Armored Knight raises its shield on its off round, and plans the next round as it ends', () => {
    const knight = enemy('armoredKnight', { hp: 220, maxHp: 220 })
    expect(knight.intent).toEqual({ kind: 'block', id: 'raiseShield', name: 'Raise Shield', value: 30 })
    const r = turn([hero()], [knight])
    expect(r.heroes[0].hp).toBe(80)
    expect(r.log.actions).toEqual([
      { uid: 'e0', id: 'raiseShield', fx: 'raiseShield', name: 'Raise Shield', hits: [], block: 30, summoned: null, stunned: false },
    ])
    expect(r.enemies[0]).toMatchObject({ block: 30, intent: { kind: 'attack', id: 'heavySwing', name: 'Heavy Swing', value: 20 } })
    // the block before the turn; the heroes after it have had the round's reset
    expect(turn([hero({ block: 9 })], [knight]).log.blockBefore).toEqual([9])
  })
})

describe("the Warden's rhythm", () => {
  it('two drawn moves, then Gather Power telegraphing the slam, then Warden Slam, again and again', () => {
    for (let seed = 0; seed < 50; seed++) {
      const rng = seededRng(seed)
      const ids = Array.from({ length: 12 }, (_, i) => planIntent('dungeonWarden', i + 1, 0, rng).id)
      const regular = warden.moves.map(m => m.intent.id)
      for (const at of [0, 1, 4, 5, 8, 9]) expect(regular).toContain(ids[at])
      for (const at of [2, 6, 10]) expect(ids[at]).toBe('gatherPower')
      for (const at of [3, 7, 11]) expect(ids[at]).toBe('wardenSlam')
    }
    expect(telegraphOf(boss(warden.prep))).toEqual(warden.hard)
    expect(telegraphOf(boss(warden.hard))).toBeNull()
    expect(telegraphOf(enemy('skeleton'))).toBeNull()
  })

  it('announces the slam at full strength even while chilled: Chill wears off in the wind-up', () => {
    const chilled = boss(warden.prep, { chilled: true })
    expect(intentView(chilled, DUNGEON_RULES).then).toEqual({ id: 'wardenSlam', name: 'Warden Slam', value: 20 })
    const wound = turn([hero()], [chilled], 3)
    expect(wound.enemies[0]).toMatchObject({ chilled: false, intent: { id: 'wardenSlam' } })
    expect(turn([hero()], wound.enemies, 4).heroes[0].hp).toBe(60)
  })

  it('draws every move over many rounds, and never a summon at the minion cap', () => {
    const rng = seededRng(7)
    const seen = (others: number) => new Set(Array.from({ length: 400 }, () => planIntent('dungeonWarden', 1, others, rng).id))
    expect(seen(0)).toEqual(new Set(['boneJab', 'stoneSkin', 'summonSkeleton']))
    expect(seen(2)).toEqual(new Set(['boneJab', 'stoneSkin']))
  })

  it('the intent the screen shows is the one the turn carries out, and the same seed plans the same fight', () => {
    const fight = (seed: number) => {
      let heroes = [hero({ hp: 999, maxHp: 999 })]
      let enemies = [boss(planIntent('dungeonWarden', 1, 0, seededRng(seed)))]
      const g = drawFrom(seed)
      const shown: string[] = []
      const done: string[] = []
      for (let round = 1; round <= 16; round++) {
        shown.push(
          enemies
            .filter(e => e.hp > 0)
            .map(e => e.intent.id)
            .join(','),
        )
        const r = enemyTurn(heroes, enemies, round, DUNGEON_RULES, g.rng)
        done.push(r.log.actions.map(a => a.id).join(','))
        ;({ heroes, enemies } = r)
      }
      return { shown, done, enemies }
    }
    const a = fight(3)
    expect(a.done).toEqual(a.shown)
    expect(fight(3)).toEqual(a)
  })
})

describe('Stone Skin', () => {
  it('raises block that soaks darts before HP, then drops when the Warden acts again', () => {
    const r = turn([hero()], [boss(move('stoneSkin'))])
    expect(r.log.actions[0]).toMatchObject({ id: 'stoneSkin', block: 40, hits: [] })
    expect(r.enemies[0].block).toBe(40)

    const darts = resolveVisit({
      seat: 0,
      visit: [{ number: 20, ring: 'treble', score: 60 }],
      heroes: [hero()],
      enemies: r.enemies,
      items: [],
      gold: 0,
      content: DEFAULT_CONTENT,
    })
    expect(darts.trace.darts[0]).toMatchObject({ damage: 20, blocked: 40, hpBefore: 300, hpAfter: 280 })
    expect(darts.enemies[0].block).toBe(0)

    const next = turn([hero()], [{ ...r.enemies[0], intent: move('boneJab') }], 2)
    expect(next.enemies[0].block).toBe(0)
  })

  it('scales with the Warden: twice the HP scaling, twice the block', () => {
    const big = boss(move('stoneSkin'), { hp: 600, maxHp: 600 })
    expect(intentValue(big.intent, big, DUNGEON_RULES)).toBe(80)
    expect(turn([hero()], [big]).enemies[0].block).toBe(80)
  })
})

describe('Summon Skeleton', () => {
  it('puts a smaller skeleton in front with a new uid, which acts from the next round', () => {
    const r = turn([hero()], [boss(move('summonSkeleton'))])
    expect(r.enemies.map(e => e.uid)).toEqual(['e1', 'e0'])
    expect(r.enemies[0]).toMatchObject({ kind: 'skeleton', hp: 50, maxHp: 50, block: 0 })
    expect(r.enemies[0].intent.id).toBe('boneSlash')
    expect(r.log.actions).toEqual([
      {
        uid: 'e0',
        id: 'summonSkeleton',
        fx: 'summonSkeleton',
        name: 'Summon Skeleton',
        hits: [],
        block: 0,
        summoned: 'e1',
        stunned: false,
      },
    ])
    expect(r.heroes[0].hp).toBe(80)
  })

  it('new uids stay unique when an earlier minion died, and no summon past the cap', () => {
    const dead = enemy('skeleton', { uid: 'e1', hp: 0 })
    const r = turn([hero()], [dead, boss(move('summonSkeleton'))])
    expect(r.enemies.map(e => e.uid)).toEqual(['e2', 'e1', 'e0'])

    const two = [enemy('skeleton', { uid: 'e1' }), enemy('skeleton', { uid: 'e2' })]
    const capped = turn([hero({ hp: 999 })], [...two, boss(move('summonSkeleton'))])
    expect(capped.enemies).toHaveLength(3)
    expect(capped.log.actions.at(-1)?.summoned).toBeNull()
  })
})

describe('the Clockmaster', () => {
  const clockmaster = (over: Partial<Enemy> = {}) => enemy('clockmaster', { hp: 200, maxHp: 200, clock: { at: 7, streak: 2 }, ...over })

  it('ticks or tocks, winds up, then chimes, and the wind-up announces the chime', () => {
    const rng = seededRng(3)
    const ids = [1, 2, 3, 4, 5, 6].map(round => planIntent('clockmaster', round, 0, rng).id)
    expect(ids.filter((_, i) => i % 3 === 0).every(id => id === 'tick' || id === 'tock')).toBe(true)
    expect(ids.filter((_, i) => i % 3 === 1)).toEqual(['windUp', 'windUp'])
    expect(ids.filter((_, i) => i % 3 === 2)).toEqual(['midnightChime', 'midnightChime'])
    expect(telegraphOf(clockmaster({ intent: { kind: 'none', id: 'windUp', name: 'Wind Up' } }))?.id).toBe('midnightChime')
  })

  it('stunned, it skips exactly the action it showed, then acts again and its streak starts over', () => {
    const chime: Intent = { kind: 'attack', id: 'midnightChime', name: 'Midnight Chime', value: 25 }
    const stunned = turn([hero()], [clockmaster({ intent: chime, stunned: true, block: 10 })], 3)
    expect(stunned.heroes[0].hp).toBe(80)
    expect(stunned.log.actions).toEqual([
      { uid: 'e0', id: 'midnightChime', fx: 'midnightChime', name: 'Midnight Chime', hits: [], block: 0, summoned: null, stunned: true },
    ])
    expect(stunned.enemies[0]).toMatchObject({ stunned: false, block: 0, clock: { at: 7, streak: 0 } })
    // Round 4 is a tick or a tock: it lands
    const next = turn([hero()], stunned.enemies, 4)
    expect(next.log.actions[0].stunned).toBe(false)
    expect(next.heroes[0].hp).toBeLessThan(80)
  })

  it('the streak never outlasts the round, stunned or not', () => {
    expect(turn([hero()], [clockmaster()]).enemies[0].clock).toEqual({ at: 7, streak: 0 })
  })

  it('a summoned clock enemy starts with its clock', () => {
    const call: Intent = { kind: 'summon', id: 'call', name: 'Call', enemy: 'clockmaster', hp: 0.5, cap: 2 }
    expect(turn([hero()], [boss(call)]).enemies[0]).toMatchObject({ kind: 'clockmaster', stunned: false, clock: { at: 1, streak: 0 } })
  })
})
