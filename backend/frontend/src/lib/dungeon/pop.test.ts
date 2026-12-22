import { describe, expect, it } from 'vitest'
import { DEFAULT_CONTENT } from '$shared/dungeon/content/overrides.js'
import { resolveVisit } from '$shared/dungeon/resolve'
import type { Enemy, Hero } from '$shared/dungeon/state'
import { beatsOf, chipOf, fxOf, popAt, signature, stacks } from './pop'

const archer: Hero = {
  seat: 0,
  classId: 'healer',
  healSegment: null,
  hp: 70,
  maxHp: 80,
  block: 3,
  artifacts: ['prayerBeads', 'crystalBall', 'tinderbox', 'spikedBuckler'],
}
const none = { kind: 'none', id: 'gatherPower', name: 'Gather Power' } as const
const slime: Enemy = {
  uid: 'e0',
  kind: 'slime',
  hp: 30,
  maxHp: 30,
  power: 1,
  burn: 0,
  chilled: false,
  block: 0,
  stunned: false,
  intent: none,
}
const skeleton: Enemy = {
  uid: 'e1',
  kind: 'skeleton',
  hp: 200,
  maxHp: 200,
  power: 1,
  burn: 0,
  chilled: false,
  block: 0,
  stunned: false,
  intent: none,
}
// S19 on the Whetstone Rune, the Brawler's x1.5 and the Slime's weak 19 kill it; T20 then burns and hits the
// Skeleton; Spiked Buckler hits with the block once the visit is over
const { trace } = resolveVisit({
  seat: 0,
  visit: [
    { number: 19, ring: 'single', score: 19 },
    { number: 20, ring: 'treble', score: 60 },
  ],
  heroes: [archer],
  enemies: [slime, skeleton],
  items: [{ number: 19, item: 'whetstoneRune' }],
  gold: 0,
  content: DEFAULT_CONTENT,
})

describe('the beats', () => {
  it('pop each dart, stack its modifiers, land it, then the visit bonus', () => {
    expect(beatsOf(trace).map(b => (b.kind === 'chip' || b.kind === 'bonus' ? `${b.kind}:${b.step.id}` : `${b.kind}:${b.dart}`))).toEqual([
      'pop:0',
      'chip:whetstoneRune',
      'chip:crystalBall',
      'chip:slime',
      'land:0',
      'pop:1',
      'chip:tinderbox',
      'land:1',
      'bonus:spikedBuckler',
    ])
  })
})

describe('popAt', () => {
  it('pops the board score, then each modifier changes the number before it lands', () => {
    expect(popAt(trace, 1)).toMatchObject({ rows: [{ label: 'S19', base: 19, chips: [], damage: null }], active: 0 })
    expect(popAt(trace, 1).now).toMatchObject({ value: 19, modified: false, chip: null, landing: false })
    expect(popAt(trace, 2).now).toMatchObject({ value: 29, modified: true, chip: { id: 'whetstoneRune' } })
    const landed = popAt(trace, 5)
    expect(landed.now).toMatchObject({ value: trace.darts[0].damage, landing: true })
    expect(landed.rows[0].damage).toBe(trace.darts[0].damage)
    expect(landed.rows[0].chips.map(c => c.id)).toEqual(['whetstoneRune', 'crystalBall', 'slime'])
  })

  it('drains the target only when its dart lands, so the kill moves the front on after it', () => {
    expect(popAt(trace, 4).hp).toEqual({ e0: 30, e1: 200 })
    expect(popAt(trace, 5).hp).toEqual({ e0: 0, e1: 200 })
    expect(trace.darts[1].target).toBe('e1')
    expect(popAt(trace, 8).hp.e1).toBe(trace.darts[1].hpAfter)
  })

  it('marks the HP a dart is about to take while it is worked out, and nothing once it landed', () => {
    expect(popAt(trace, 0).losing).toEqual({})
    for (const n of [1, 2, 3, 4]) expect(popAt(trace, n).losing).toEqual({ e0: 30 })
    expect(popAt(trace, 5).losing).toEqual({})
    expect(popAt(trace, 6).losing).toEqual({ e1: 200 - trace.darts[1].hpAfter })
    expect(popAt(trace, 1e6).losing).toEqual({})
  })

  it('stacks the visit total dart by dart, then the bonus', () => {
    expect(popAt(trace, 4).total).toBe(0)
    expect(popAt(trace, 5).total).toBe(trace.darts[0].damage)
    expect(popAt(trace, 8).total).toBe(trace.darts[0].damage + trace.darts[1].damage)
    const end = popAt(trace, 10)
    expect(end.bonus.map(s => s.id)).toEqual(['spikedBuckler'])
    expect(end).toMatchObject({ total: trace.total, done: true, now: null, active: null })
    expect(end.hp).toEqual(Object.fromEntries(trace.enemies.map(e => [e.uid, e.hpAfter])))
  })

  it('holds the last beat, then ends one step past it', () => {
    expect(popAt(trace, 9)).toMatchObject({ done: false, now: { landing: true } })
    expect(popAt(trace, 1e6)).toEqual(popAt(trace, beatsOf(trace).length + 1))
  })
})

describe('chips', () => {
  it('say the change in its colour and who made it; a defence names its spot', () => {
    const [, rune, ball, weak] = trace.darts[0].steps
    expect(chipOf(rune, trace.darts[0])).toMatchObject({ change: '+10', name: 'Whetstone Rune', line: '#5aa0e8' })
    expect(chipOf(ball, trace.darts[0])).toMatchObject({ change: '+15', name: 'Crystal Ball', artifact: 'crystalBall' })
    // A run's own names: an admin may rename an item or add one
    expect(chipOf(rune, trace.darts[0], { whetstoneRune: 'Grindstone' }).name).toBe('Grindstone')
    expect(chipOf({ ...rune, id: 'sharpRune' }, trace.darts[0], { sharpRune: 'Sharp Rune' }).name).toBe('Sharp Rune')
    expect(chipOf(weak, trace.darts[0])).toMatchObject({ change: '×2', name: 'Weak to 19' })
    const burn = trace.darts[1].steps.find(s => s.effect === 'burn')!
    expect(chipOf(burn, trace.darts[1])).toMatchObject({ change: 'Burn 10', name: 'Tinderbox', artifact: 'tinderbox' })
    expect([rune, burn].map(stacks)).toEqual([true, false])
  })
})

describe('signature', () => {
  it('tells a dart added from one changed', () => {
    const two = signature(trace)
    const one = signature({ ...trace, darts: trace.darts.slice(0, 1), afterVisit: [] })
    expect(one.every((x, i) => two[i] === x)).toBe(true)
    const changed = signature({ ...trace, darts: [{ ...trace.darts[0], number: 20 }] })
    expect(changed[0]).not.toBe(one[0])
  })
})

describe('fxOf', () => {
  it('a killing dart lands as a crit, Burn on its target, the bonus hit on the front enemy', () => {
    const beats = beatsOf(trace)
    expect(fxOf(beats[4], trace)).toEqual({ kind: 'crit', at: { enemy: 'e0' } })
    expect(fxOf(beats[6], trace)).toEqual({ kind: 'burn', at: { enemy: 'e1' } })
    expect(fxOf(beats[8], trace)).toEqual({ kind: 'hit', at: { enemy: 'e1' } })
    expect(fxOf(beats[0], trace)).toBeNull()
  })
})

describe('status effects', () => {
  it('play Burn once per application and never on a dart that applies none', () => {
    const r = resolveVisit({
      seat: 0,
      visit: [
        { number: 1, ring: 'treble', score: 3 },
        { number: 1, ring: 'single', score: 1 },
        { number: 1, ring: 'treble', score: 3 },
      ],
      heroes: [{ ...archer, artifacts: ['tinderbox'] }],
      enemies: [skeleton],
      items: [],
      gold: 0,
      content: DEFAULT_CONTENT,
    })
    const cues = beatsOf(r.trace).map(b => fxOf(b, r.trace))
    const burns = cues.flatMap((c, i) => (c?.kind === 'burn' ? [beatsOf(r.trace)[i]] : []))
    expect(burns.map(b => ('dart' in b ? b.dart : null))).toEqual([0, 2])
  })
  it('play Chill on its target when a double chills it', () => {
    const r = resolveVisit({
      seat: 0,
      visit: [{ number: 1, ring: 'double', score: 2 }],
      heroes: [{ ...archer, artifacts: ['frostbiteDagger'] }],
      enemies: [skeleton],
      items: [],
      gold: 0,
      content: DEFAULT_CONTENT,
    })
    expect(
      beatsOf(r.trace)
        .map(b => fxOf(b, r.trace))
        .filter(c => c?.kind === 'chill'),
    ).toEqual([{ kind: 'chill', at: { enemy: 'e1' } }])
  })
})

describe('where the number pops', () => {
  it("is the dart's own target by id: the killing dart over the one it killed, the next over the next", () => {
    const targets = beatsOf(trace).map((_, i) => popAt(trace, i + 1).now?.target)
    const landed = beatsOf(trace).findIndex(b => b.kind === 'land' && b.dart === 0)
    expect(targets.slice(0, landed + 1).every(t => t === 'e0')).toBe(true)
    const second = beatsOf(trace).findIndex(b => b.kind === 'pop' && b.dart === 1)
    expect(targets[second]).toBe('e1')
    expect(targets[beatsOf(trace).findIndex(b => b.kind === 'land' && b.dart === 1)]).toBe('e1')
  })
})

describe('a dart into block', () => {
  it('lands with what got through the block and what the block soaked', () => {
    const walled = resolveVisit({
      seat: 0,
      visit: [{ number: 20, ring: 'treble', score: 60 }],
      heroes: [{ ...archer, artifacts: [] }],
      enemies: [{ ...skeleton, block: 30 }],
      items: [],
      gold: 0,
      content: DEFAULT_CONTENT,
    }).trace
    const landed = popAt(walled, beatsOf(walled).length)
    expect(landed.rows[0]).toMatchObject({ damage: 30, blocked: 30 })
    expect(landed.now).toMatchObject({ value: 30, blocked: 30, landing: true })
    // the block stays on the plate until the dart lands: what it will soak is added back before
    const land = beatsOf(walled).findIndex(b => b.kind === 'land')
    expect(popAt(walled, land).soaking).toEqual({ e1: 30 })
    expect(landed.soaking).toEqual({})
    expect(popAt(walled, beatsOf(walled).length + 1).soaking).toEqual({})
  })
})
