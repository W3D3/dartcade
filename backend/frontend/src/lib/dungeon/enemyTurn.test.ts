import { describe, expect, it } from 'vitest'
import { INTENT_IDS } from '$shared/dungeon/content/enemies'
import { ATTACK_FX, DEFAULT_ATTACK, attackFxOf } from './attackFx'
import { turnAt, turnBeats, turnCues } from './enemyTurn'
import { FX } from './fx/effects'

// As the engine leaves them: the round's reset took the block left after the hits
const heroes = [
  { seat: 0, hp: 60, block: 0 },
  { seat: 1, hp: 0, block: 0 },
]
// A Skeleton's Bone Slash (one hero partly blocked, one knocked out), the Knight raising its shield, the boss's slam, Burn last
const log = {
  actions: [
    {
      uid: 'e0',
      id: 'boneSlash',
      fx: 'boneSlash',
      name: 'Bone Slash',
      hits: [
        { seat: 0, blocked: 3, damage: 5 },
        { seat: 1, blocked: 0, damage: 8 },
      ],
      block: 0,
      summoned: null,
      stunned: false,
    },
    { uid: 'e1', id: 'raiseShield', fx: 'raiseShield', name: 'Raise Shield', hits: [], block: 0, summoned: null, stunned: false },
    {
      uid: 'e2',
      id: 'wardenSlam',
      fx: 'wardenSlam',
      name: 'Warden Slam',
      hits: [{ seat: 0, blocked: 0, damage: 25 }],
      block: 0,
      summoned: null,
      stunned: false,
    },
  ],
  burns: [{ uid: 'e0', damage: 10 }],
  blockBefore: [3, 2],
}

describe('the attack mapping', () => {
  it('has an entry for every intent in the content, each a pixel effect the stage has', () => {
    for (const id of INTENT_IDS) expect(ATTACK_FX[id], id).toBeDefined()
    for (const fx of Object.values(ATTACK_FX)) if (fx !== 'default') expect(FX[fx.effect]).toBeDefined()
  })
  it('plays the generic attack for an intent it does not know', () => expect(attackFxOf('newAttack')).toBe(DEFAULT_ATTACK))
})

describe('the enemies turn', () => {
  it('winds up and lands each action in order, Burn last', () => {
    expect(turnBeats(log).map(b => (b.kind === 'burn' ? 'burn' : `${b.kind}:${b.action}`))).toEqual([
      'wind:0',
      'impact:0',
      'wind:1',
      'impact:1',
      'wind:2',
      'impact:2',
      'burn',
    ])
  })
  it('drains each hero as the blows land, block first', () => {
    expect(turnAt(log, heroes, 0).heroes).toEqual({ 0: { hp: 90, block: 3 }, 1: { hp: 8, block: 2 } })
    const slash = turnAt(log, heroes, 2)
    expect(slash.heroes).toEqual({ 0: { hp: 85, block: 0 }, 1: { hp: 0, block: 2 } })
    expect(slash.hits.map(h => [h.seat, h.damage, h.blocked])).toEqual([
      [0, 5, 3],
      [1, 8, 0],
    ])
    expect(slash).toMatchObject({ acting: { uid: 'e0', anim: 'lunge' }, flinch: [0, 1], shake: 1 })
    expect(turnAt(log, heroes, 4)).toMatchObject({ acting: { uid: 'e1', anim: 'glow' }, hits: [], flinch: [], shake: 0 })
    expect(turnAt(log, heroes, 6)).toMatchObject({ acting: { uid: 'e2', anim: 'jump' }, shake: 3 })
    expect(turnAt(log, heroes, 99)).toMatchObject({ heroes: { 0: { hp: 60, block: 0 }, 1: { hp: 0, block: 0 } }, acting: null, done: true })
  })
  it('keeps the block a hero had until a blow takes it; the round reset shows once the turn is over', () => {
    const shield = {
      actions: [
        { uid: 'e1', id: 'raiseShield', fx: 'raiseShield', name: 'Raise Shield', hits: [], block: 0, summoned: null, stunned: false },
      ],
      burns: [],
      blockBefore: [7],
    }
    const after = [{ seat: 0, hp: 50, block: 0 }]
    expect(turnAt(shield, after, 1).heroes[0]).toEqual({ hp: 50, block: 7 })
    expect(turnAt(shield, after, 2).heroes[0]).toEqual({ hp: 50, block: 7 })
    expect(turnAt(shield, after, 3).heroes[0]).toEqual({ hp: 50, block: 0 })
    // 10 block, Bone Slash for 8: 2 left until the reset
    const slash = {
      actions: [
        {
          uid: 'e0',
          id: 'boneSlash',
          fx: 'boneSlash',
          name: 'Bone Slash',
          hits: [{ seat: 0, blocked: 8, damage: 0 }],
          block: 0,
          summoned: null,
          stunned: false,
        },
      ],
      burns: [],
      blockBefore: [10],
    }
    expect(turnAt(slash, after, 1).heroes[0].block).toBe(10)
    expect(turnAt(slash, after, 2).heroes[0].block).toBe(2)
  })
  it('plays each action where its mapping says: on the heroes it hits, on itself, across the floor', () => {
    const beats = turnBeats(log)
    expect(turnCues(beats[0], log)).toEqual([])
    expect(turnCues(beats[1], log)).toEqual([
      { kind: 'slash', at: { hero: 0 } },
      { kind: 'slash', at: { hero: 1 } },
    ])
    expect(turnCues(beats[3], log)).toEqual([{ kind: 'shield', at: { enemy: 'e1' } }])
    expect(turnCues(beats[5], log)).toEqual([{ kind: 'shockwave', at: { floor: true } }])
    expect(turnCues(beats[6], log)).toEqual([{ kind: 'scorch', at: { enemy: 'e0' } }])
    const unknown = {
      actions: [
        {
          uid: 'e0',
          id: 'newAttack',
          fx: 'newAttack',
          name: 'New',
          hits: [{ seat: 0, blocked: 0, damage: 1 }],
          block: 0,
          summoned: null,
          stunned: false,
        },
      ],
      burns: [],
      blockBefore: [0],
    }
    expect(turnCues(turnBeats(unknown)[1], unknown)).toEqual([{ kind: 'hit', at: { hero: 0 } }])
  })
  it('keeps a summoned enemy off the stage and a raised block unseen until that action lands', () => {
    const summon = {
      actions: [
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
      ],
      burns: [],
      blockBefore: [0],
    }
    expect(turnAt(summon, [], 1)).toMatchObject({ hidden: ['e1'], rising: null, acting: { uid: 'e0', anim: 'rear' } })
    expect(turnAt(summon, [], 2)).toMatchObject({ hidden: [], rising: { uid: 'e1' } })
    expect(turnAt(summon, [], 3)).toMatchObject({ hidden: [], rising: null, done: true })
    expect(turnCues(turnBeats(summon)[1], summon)).toEqual([{ kind: 'bones', at: { enemy: 'e1' } }])

    const skin = {
      actions: [{ uid: 'e0', id: 'stoneSkin', fx: 'stoneSkin', name: 'Stone Skin', hits: [], block: 40, summoned: null, stunned: false }],
      burns: [],
      blockBefore: [0],
    }
    expect(turnAt(skin, [], 1).unblocked).toEqual(['e0'])
    expect(turnAt(skin, [], 2).unblocked).toEqual([])
    expect(turnCues(turnBeats(skin)[1], skin)).toEqual([{ kind: 'stone', at: { enemy: 'e0' } }])
  })
})
