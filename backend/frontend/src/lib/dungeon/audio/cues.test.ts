import { describe, expect, it } from 'vitest'
import { DEFAULT_CONTENT } from '$shared/dungeon/content/overrides.js'
import { resolveVisit } from '$shared/dungeon/resolve'
import type { Enemy, Hero } from '$shared/dungeon/state'
import { ATTACK_FX, attackFxOf } from '../attackFx'
import { turnBeats } from '../enemyTurn'
import { FX } from '../fx/effects'
import { beatsOf } from '../pop'
import { BIG_DAMAGE, FX_SOUND, beatSounds, changeSounds, dartSound, downSounds, sceneOfGame, trackOfGame, turnSounds } from './cues'
import { SCENES, isSfx, isTrack } from './registry'

const archer: Hero = {
  seat: 0,
  classId: 'archer',
  healSegment: null,
  hp: 70,
  maxHp: 80,
  block: 3,
  artifacts: ['huntersQuiver', 'tinderbox', 'spikedBuckler'],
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
  intent: none,
  stunned: false,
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
  intent: none,
  stunned: false,
}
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

const ids = (cues: { id: string }[]) => cues.map(c => c.id)

describe('the visit cues', () => {
  it('sounds every beat of a visit: the dart by its ring, each modifier, the landing, a kill', () => {
    const beats = beatsOf(trace)
    const played = beats.map(b => ids(beatSounds(b, trace)))
    expect(played[0]).toEqual(['dart.single'])
    expect(played[1]).toEqual(['pop.tick']) // the Whetstone Rune adds to the number
    expect(played.flat()).toContain('hit.weak') // the Slime is weak to 19
    expect(played[beats.findIndex(b => b.kind === 'land')]).toEqual(['fx.crit', 'kill']) // the killing landing
    expect(played.flat()).toContain('dart.treble')
    expect(played.flat()).toContain('fx.burn')
    expect(played.flat().every(isSfx)).toBe(true)
  })

  it('sounds a dart by where it landed, a miss off the board apart', () => {
    expect([
      dartSound('double', 16),
      dartSound('bull', 25),
      dartSound('bullseye', 25),
      dartSound('miss', 20),
      dartSound('miss', 0),
    ]).toEqual(['dart.double', 'dart.bull', 'dart.bull', 'dart.miss', 'dart.outside'])
  })

  it('chimes a big hit that is not a kill', () => {
    const big = { ...trace, darts: trace.darts.map(d => ({ ...d, killed: false, damage: BIG_DAMAGE + 1 })) }
    expect(ids(beatSounds({ kind: 'land', dart: 0 }, big))).toEqual(['fx.crit', 'pop.chime'])
  })

  it('ticks, moves and stuns the clock of a clock enemy', () => {
    const land = (clock: { before: { at: number; streak: number }; after: { at: number; streak: number }; stun: boolean }) =>
      ids(
        beatSounds(
          { kind: 'land', dart: 0 },
          { ...trace, darts: [{ ...trace.darts[0], killed: false, damage: 1, clock }, ...trace.darts.slice(1)] },
        ),
      )
    expect(land({ before: { at: 3, streak: 1 }, after: { at: 3, streak: 2 }, stun: false })).toEqual(['fx.hit', 'clock.tick'])
    expect(land({ before: { at: 3, streak: 2 }, after: { at: 3, streak: 3 }, stun: true })).toEqual(['clock.stun'])
    expect(land({ before: { at: 3, streak: 2 }, after: { at: 7, streak: 0 }, stun: false })).toEqual(['fx.hit', 'clock.move'])
  })

  it('has a sound for every pixel effect, so no attack is silent', () => {
    expect(Object.keys(FX).filter(k => !isSfx(FX_SOUND[k as keyof typeof FX]))).toEqual([])
    for (const id of Object.keys(ATTACK_FX)) expect(isSfx(FX_SOUND[attackFxOf(id).effect]), id).toBe(true)
  })
})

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
const heroes = [
  { seat: 0, hp: 60, block: 0 },
  { seat: 1, hp: 0, block: 0 },
]

describe('the enemies turn cues', () => {
  it('shows each move, sounds its effect, and ticks Burn last', () => {
    const played = turnBeats(log).map(b => ids(turnSounds(b, log)))
    expect(played).toEqual([['telegraph'], ['fx.slash', 'fx.slash'], [], ['fx.shield'], ['telegraph'], ['fx.shockwave'], ['fx.scorch']])
  })

  it('shows no move for a stunned enemy and sounds its stun, not its attack', () => {
    const stunned = { ...log, actions: [{ ...log.actions[0], stunned: true }] }
    expect(turnBeats(stunned).map(b => ids(turnSounds(b, stunned)))).toEqual([[], ['clock.stun'], ['fx.scorch']])
  })

  it('knocks a hero down on the impact that does it, not before', () => {
    expect(downSounds(log, heroes, 0)).toEqual([])
    expect(ids(downSounds(log, heroes, 1))).toEqual(['hero.down'])
    expect(downSounds(log, heroes, 2)).toEqual([])
  })
})

const run = (o: Partial<Parameters<typeof changeSounds>[0]> = {}) => ({
  phase: 'map' as const,
  battle: null,
  outcome: null,
  shop: false,
  floor: 1,
  votes: [null, null],
  event: null,
  lastEvent: null,
  taken: null,
  placing: null,
  lastHeal: null,
  lastReward: null,
  ...o,
})
const battle = (room: 'fight' | 'elite' | 'boss') => ({ room, round: 1, target: null, enemies: [], lastEnemyTurn: null })

describe('the run cues', () => {
  it('plays a track in every scene, by the room', () => {
    expect(SCENES.length).toBeGreaterThan(0)
    expect(trackOfGame(run({ phase: 'setup' }))).toBe('menu')
    expect(trackOfGame(run())).toBe('map')
    expect(sceneOfGame(run({ phase: 'battle', battle: battle('elite') }))).toBe('elite')
    expect(sceneOfGame(run({ phase: 'battle', battle: battle('boss') }))).toBe('boss')
    expect(sceneOfGame(run({ phase: 'treasure', shop: true }))).toBe('shop')
    expect(trackOfGame(run({ phase: 'treasure' }))).toBe('calm')
    expect(trackOfGame(run({ phase: 'ended', outcome: 'victory' }))).toBe('victory')
    expect(isTrack(trackOfGame(run({ phase: 'ended', outcome: 'defeat' })))).toBe(true)
  })

  it('sounds a room entered, the boss, a vote, a pick, a purchase and the end of the run', () => {
    const map = run()
    expect(ids(changeSounds(map, run({ phase: 'battle', battle: battle('fight') })))).toEqual(['room.enter'])
    expect(ids(changeSounds(map, run({ phase: 'battle', battle: battle('boss') })))).toEqual(['boss.intro'])
    expect(ids(changeSounds(map, run({ votes: ['left', null] })))).toEqual(['vote.cast'])
    expect(ids(changeSounds(run({ phase: 'treasure', taken: [[]] }), run({ phase: 'treasure', taken: [['tinderbox']] })))).toEqual([
      'treasure.pick',
    ])
    expect(
      ids(
        changeSounds(run({ phase: 'treasure', shop: true, taken: [[]] }), run({ phase: 'treasure', shop: true, taken: [['tinderbox']] })),
      ),
    ).toEqual(['shop.buy'])
    // a hero's second purchase in the same shop sounds too
    expect(
      ids(
        changeSounds(
          run({ phase: 'treasure', shop: true, taken: [['tinderbox']] }),
          run({ phase: 'treasure', shop: true, taken: [['tinderbox', 'pinCushion']] }),
        ),
      ),
    ).toEqual(['shop.buy'])
    expect(ids(changeSounds(run({ phase: 'battle', battle: battle('boss') }), run({ phase: 'ended', outcome: 'victory' })))).toEqual([
      'run.win',
    ])
    expect(ids(changeSounds(run({ phase: 'battle', battle: battle('boss') }), run({ phase: 'ended', outcome: 'defeat' })))).toEqual([
      'run.lose',
    ])
  })

  it('is quiet when nothing changed', () => {
    expect(changeSounds(run(), run())).toEqual([])
  })
})
