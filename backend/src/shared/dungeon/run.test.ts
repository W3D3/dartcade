import type { ArtifactDef } from './content/artifactRules.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Hit } from './hit.js'
import type { EnemyId } from './content/enemies.js'
import type { RoomType } from './content/rooms.js'
import type { Enemy } from './state.js'
import {
  beginRun,
  devResolveRoom,
  endVisit,
  pickClass,
  passTreasure,
  pickTreasure,
  priceOf,
  startRun,
  throwDart,
  voteEvent,
  type Battle,
  type RunState,
} from './run.js'
import { ARTIFACTS, isClassArtifact } from './content/artifacts.js'
import { runSummary } from './summary.js'
import { DEFAULT_CONFIG, DUNGEON_RULES, type DungeonConfig } from './rules.js'

// The drop chances are rules data; the tests set them (drops off by default, so a won fight goes straight on)
const DROPS = DUNGEON_RULES.itemDrop as { fight: number; elite: number; boss: number }
const DEFAULT_DROPS = { ...DROPS }
const setDrops = (chances: Partial<typeof DROPS>) => Object.assign(DROPS, chances)
beforeEach(() => setDrops({ fight: 0, elite: 0 }))
afterEach(() => setDrops(DEFAULT_DROPS))

const T = (n: number): Hit => ({ number: n, ring: 'treble', score: 3 * n })
const S = (n: number): Hit => ({ number: n, ring: 'single', score: n })
const D = (n: number): Hit => ({ number: n, ring: 'double', score: 2 * n })
const MISS: Hit = { number: 0, ring: 'miss', score: 0 }
const LEFT = S(19)
const RIGHT = S(1)
const KILL = [D(19), D(19), D(19)]

const visit = (s: RunState, hits: Hit[]) => endVisit(hits.reduce(throwDart, s))

function battleOf(s: RunState): Battle {
  if (s.scene.phase !== 'battle') throw new Error(`in ${s.scene.phase}, not a battle`)
  return s.scene.battle
}

const picked = (cfg: Partial<DungeonConfig>, seats: number, seed: number) => {
  let s = startRun({ ...DEFAULT_CONFIG, ...cfg }, seats, seed)
  for (let seat = 0; seat < seats; seat++) s = pickClass(s, seat, ['archer', 'brawler', 'mage', 'guardian'][seat], null)
  return s
}

/** Started: the party is in the floor 1 fight (the only way up). */
const ready = (cfg: Partial<DungeonConfig> = {}, seats = 1, seed = 1): RunState => beginRun(picked(cfg, seats, seed))

/** The fight with its front enemy at `hp`. */
function withFrontHp(s: RunState, hp: number): RunState {
  if (s.scene.phase !== 'battle') throw new Error('not in a fight')
  const enemies = s.scene.battle.enemies.map((e, i) => (i === 0 ? { ...e, hp } : e))
  return { ...s, scene: { phase: 'battle', battle: { ...s.scene.battle, enemies } } }
}

/** Throws good darts until the fight is over. */
function win(s: RunState): RunState {
  for (let i = 0; i < 50 && s.scene.phase === 'battle'; i++) s = visit(s, KILL)
  return s
}

// A started run (in the floor 1 fight) whose floor 2 has `type` on the left and a fight on the right, then the boss
const withRoom = (s: RunState, type: RoomType): RunState => ({
  ...s,
  map: {
    lanes: 5,
    floors: [
      [{ lane: 2, type: 'fight' }],
      [
        { lane: 1, type },
        { lane: 3, type: 'fight' },
      ],
      [{ lane: 2, type: 'boss' }],
    ],
  },
})

/** Plays until the run ends or `limit` steps: battle darts from `aim`, votes on the left, the first treasure and decision. */
function autoplay(s: RunState, aim: Hit[], limit = 500): RunState {
  for (let i = 0; i < limit && s.scene.phase !== 'ended'; i++) {
    if (s.scene.phase === 'map') s = visit(s, [LEFT])
    else if (s.scene.phase === 'battle' || s.scene.phase === 'rest') s = visit(s, aim)
    else if (s.scene.phase === 'treasure') s = pickTreasure(s, s.turn, 0)
    else if (s.scene.phase === 'event') s = voteEvent(s, s.turn, 0)
  }
  return s
}

const roster: Readonly<Record<string, ArtifactDef>> = ARTIFACTS

describe('setup', () => {
  it('waits for the host to start once every hero has a class, then enters the floor 1 fight at full HP', () => {
    let s = startRun(DEFAULT_CONFIG, 2, 1)
    s = pickClass(s, 0, 'brawler', null)
    expect(s.turn).toBe(1)
    expect(beginRun(s)).toBe(s) // a hero has no class yet
    s = pickClass(s, 1, 'healer', null)
    expect(s.heroes[1].classId).toBeNull() // the Healer needs a number
    s = pickClass(s, 1, 'healer', 6)
    expect(s.scene.phase).toBe('setup')
    expect(s.map.floors).toEqual([])
    s = beginRun(s)
    expect(s.scene.phase).toBe('battle')
    expect(s).toMatchObject({ floor: 1, room: 2, path: [2] })
    expect(s.map.floors).toHaveLength(9)
    expect(s.heroes.map(h => [h.classId, h.hp, h.maxHp, h.healSegment])).toEqual([
      ['brawler', 96, 96, null],
      ['healer', 80, 80, 6],
    ])
  })

  it("plays the difficulty and length of the config it was started with (the lobby's)", () => {
    const s = beginRun(picked({ difficulty: 'hard', floors: 5 }, 1, 1))
    expect(s.cfg).toEqual({ difficulty: 'hard', floors: 5 })
    expect(s.map.floors).toHaveLength(5)
    expect(runSummary(s)).toMatchObject({ difficulty: 'hard', floors: 5 })
  })

  it('gives each class its starting artifact and lets no two heroes share a class', () => {
    let s = pickClass(startRun(DEFAULT_CONFIG, 2, 1), 0, 'archer', null)
    expect(s.heroes[0].artifacts).toEqual(['huntersQuiver'])
    expect(pickClass(s, 1, 'archer', null)).toBe(s)
    s = pickClass(s, 0, 'mage', null)
    expect(s.heroes[0]).toMatchObject({ classId: 'mage', artifacts: ['chainTome'] })
  })

  it('ignores an unknown class', () => {
    const s = startRun(DEFAULT_CONFIG, 1, 1)
    expect(pickClass(s, 0, 'wizard', null)).toBe(s)
  })
})

describe('the map vote', () => {
  it('counts one dart per living hero and moves one lane left or right', () => {
    let s = win(ready({ difficulty: 'easy' }, 2))
    expect(s.scene).toMatchObject({ phase: 'map', votes: [null, null] })
    s = visit(s, [S(20), S(3), LEFT]) // 20 and 3 vote for neither; 19 is left
    expect(s.scene).toMatchObject({ phase: 'map', votes: ['left', null] })
    expect(s.turn).toBe(1)
    s = visit(s, [RIGHT])
    // A tie: drawn from the run's generator
    expect(s.floor).toBe(2)
    expect([1, 3]).toContain(s.room)
    expect(s.path).toEqual([2, s.room])
  })

  it('makes the same hero throw again when no dart voted', () => {
    const s = visit(win(ready({ difficulty: 'easy' })), [S(20), MISS])
    expect(s.scene).toMatchObject({ phase: 'map', votes: [null] })
  })

  it('takes the only way up without a vote (a room on the edge, the boss)', () => {
    let s = visit(win(withRoom(ready({ difficulty: 'easy' }), 'fight')), [LEFT])
    for (let i = 0; i < 50 && s.floor === 2; i++) s = visit(s, KILL)
    expect(s.scene.phase).toBe('battle')
    expect(s).toMatchObject({ floor: 3, room: 2 })
  })
})

describe('the turn order after a vote', () => {
  const at = (hit: Hit, x: number, y: number): Hit => ({ ...hit, at: { x, y } })
  // A party of `n` at the map, nobody having voted yet
  const atMap = (n: number) => win(withRoom(ready({ difficulty: 'easy' }, n), 'fight'))
  const voteAll = (s: RunState, hits: Hit[]) => hits.reduce((run, h) => visit(run, [h]), s)

  it('makes everyone throw: a majority already decided does not end the vote', () => {
    let s = atMap(3)
    s = visit(s, [LEFT])
    s = visit(s, [LEFT])
    expect(s.scene.phase).toBe('map')
    expect(s.turn).toBe(2)
    s = visit(s, [RIGHT])
    expect(s.scene.phase).toBe('battle')
  })

  it('acts closest to the bull first, farthest last', () => {
    const s = voteAll(atMap(3), [at(LEFT, -0.8, 0.1), at(RIGHT, 0.05, 0.02), at(LEFT, -0.3, -0.2)])
    expect(s.order).toEqual([1, 2, 0])
    expect(s.turn).toBe(1) // the first of the room is the closest dart
    expect(s.scene.phase).toBe('battle')
  })

  it('takes a dart on the axis by the side of the board it landed on, and a bull dart counts with its position', () => {
    const s = atMap(2)
    expect(visit(s, [at(S(20), -0.2, 0.5)]).scene).toMatchObject({ votes: ['left', null] })
    expect(visit(s, [at({ number: 25, ring: 'bullseye', score: 50 }, 0.01, 0)]).scene).toMatchObject({ votes: ['right', null] })
  })

  it('without positions orders by ring, then keeps the order before for ties', () => {
    // a double is far, a single nearer, a treble nearer than the double; equal rings tie
    expect(voteAll(atMap(3), [D(19), { number: 1, ring: 'treble', score: 3 }, RIGHT]).order).toEqual([2, 1, 0])
    expect(voteAll(atMap(3), [S(19), S(11), S(6)]).order).toEqual([0, 1, 2])
  })

  it('keeps the order before on ties at the next vote', () => {
    const first = voteAll(atMap(3), [at(LEFT, -0.9, 0), at(LEFT, -0.1, 0), at(RIGHT, 0.4, 0)])
    expect(first.order).toEqual([1, 2, 0])
    const again: RunState = { ...first, scene: { phase: 'map', votes: [null, null, null], darts: [null, null, null] }, turn: 1, visit: [] }
    expect(voteAll(again, [S(19), S(11), S(6)]).order).toEqual([1, 2, 0])
  })

  it('skips a dead hero: they neither vote nor act', () => {
    const s = atMap(3)
    const down = { ...s, heroes: s.heroes.map(h => (h.seat === 1 ? { ...h, hp: 0 } : h)) }
    const after = voteAll(down, [at(LEFT, -0.9, 0), at(RIGHT, 0.2, 0)])
    expect(after.scene.phase).toBe('battle')
    expect(after.order).toEqual([2, 0, 1])
    expect(after.turn).toBe(2)
  })

  it('leaves a solo hero alone and decides a half tie with the same order every replay', () => {
    expect(voteAll(atMap(1), [LEFT]).order).toEqual([0])
    const run = () => voteAll(atMap(2), [at(LEFT, -0.6, 0), at(RIGHT, 0.2, 0)])
    expect(run().order).toEqual([1, 0])
    expect(run()).toEqual(run())
  })
})

describe('a fight', () => {
  it('resolves each dart as it lands, ends the visit at the third and passes the turn at the takeout', () => {
    let s = ready({}, 2)
    const hp = battleOf(s).enemies[0].hp
    s = throwDart(s, S(1))
    expect(battleOf(s).resolved).toBe(false)
    expect(s.trace?.darts).toHaveLength(1)
    expect(battleOf(s).enemies[0].hp).toBe(hp - s.trace!.darts[0].damage)
    expect(s.stats[0].damage).toBe(s.trace?.total)
    s = [S(1), S(1)].reduce(throwDart, s)
    expect(battleOf(s).resolved).toBe(true)
    expect(s.trace?.darts).toHaveLength(3)
    expect(s.turn).toBe(0)
    expect(throwDart(s, S(20))).toBe(s) // a fourth dart changes nothing
    s = endVisit(s)
    expect(s.turn).toBe(1)
  })

  it('a kill retargets the next dart at once', () => {
    let s = ready({}, 1)
    const two = { ...battleOf(s), enemies: [0, 1].map(i => ({ ...battleOf(s).enemies[0], uid: `e${i}`, hp: 30, maxHp: 30 })) }
    s = { ...s, scene: { phase: 'battle', battle: two } }
    s = throwDart(s, D(19))
    expect(s.trace?.darts[0]).toMatchObject({ target: 'e0', killed: true })
    expect(battleOf(s).enemies.map(e => e.hp)).toEqual([0, 30])
    s = throwDart(s, S(5))
    expect(s.trace?.darts[1]).toMatchObject({ target: 'e1', hpBefore: 30 })
  })

  it('ends the visit once no enemy is left; the takeout wins the fight', () => {
    let s = ready({ difficulty: 'easy' }, 1)
    s = { ...s, scene: { phase: 'battle', battle: { ...battleOf(s), enemies: battleOf(s).enemies.map(e => ({ ...e, hp: 5 })) } } }
    s = throwDart(s, D(19))
    expect(battleOf(s).resolved).toBe(true)
    expect(throwDart(s, S(20))).toBe(s)
    expect(endVisit(s).scene.phase).toBe('map')
  })

  it('fires the after-visit triggers when a visit ends early at the takeout', () => {
    let s = ready({}, 1)
    s = { ...s, heroes: s.heroes.map(h => ({ ...h, artifacts: ['spikedBuckler'], block: 7 })) }
    const hp = battleOf(s).enemies[0].hp
    s = endVisit(throwDart(s, MISS))
    expect(s.trace?.afterVisit).toEqual([expect.objectContaining({ id: 'spikedBuckler', effect: 'damage', value: 7 })])
    expect(s.trace?.total).toBe(7)
    expect(battleOf(s).enemies[0].hp).toBe(hp - 7)
  })

  it('lets the enemies attack every living hero after the round, then starts the next round', () => {
    let s = ready({}, 2)
    s = visit(s, [MISS, MISS, MISS])
    s = visit(s, [MISS, MISS, MISS])
    expect(battleOf(s).round).toBe(2)
    expect(battleOf(s).lastEnemyTurn?.actions.length).toBeGreaterThan(0)
    expect(s.heroes.every(h => h.hp < h.maxHp)).toBe(true)
    expect(s.turn).toBe(0)
  })

  it('pays gold and returns to the map when the last enemy falls', () => {
    const s = win(ready({ difficulty: 'easy' }))
    expect(s.scene.phase).toBe('map')
    expect(s.cleared).toBe(1)
    expect(s.gold).toBe(10)
    expect(s.lastReward).toEqual({ gold: 10, artifact: false, item: null, cleared: 1 })
  })

  it("keeps each hero's numbers for the summary", () => {
    // A weak front enemy, so the double 19 overkills it
    const s = visit(withFrontHp(ready({}, 2), 40), [D(1), D(19)])
    const st = s.stats[0]
    // Overkill is wasted: the damage is the HP the front enemy lost, not the rolled total
    expect(st.damage).toBe(s.trace?.enemies.reduce((n, e) => n + e.hpBefore - e.hpAfter, 0))
    expect(st.damage).toBeLessThan(s.trace?.total ?? 0)
    expect(st.bestVisit).toBe(st.damage)
    // The best dart is what it took off the enemy, so it never exceeds the hero's whole damage
    expect(st.bestDart).toMatchObject({ number: 19, ring: 'double' })
    expect(st.bestDart?.damage).toBeLessThanOrEqual(st.damage)
    const dart = s.trace?.darts[1]
    expect(st.bestDart?.damage).toBe((dart?.hpBefore ?? 0) - (dart?.hpAfter ?? 0))
    expect(st.damageByFloor).toEqual([st.damage])
    expect(s.best).toMatchObject({
      seat: 0,
      damage: st.damage,
      darts: [
        { number: 1, ring: 'double' },
        { number: 19, ring: 'double' },
      ],
    })
    expect(s.stats[1]).toEqual({ damage: 0, bestVisit: 0, healed: 0, blocked: 0, bestDart: null, damageByFloor: [] })
  })
})

describe('rooms', () => {
  it('rest heals each living hero by their visit, capped at max HP', () => {
    let s = win(withRoom(ready({ difficulty: 'easy' }, 2), 'rest'))
    s = visit(visit({ ...s, heroes: s.heroes.map(h => ({ ...h, hp: 40 })) }, [LEFT]), [LEFT])
    expect(s.scene.phase).toBe('rest')
    s = visit(s, [S(20), S(20), S(5)])
    expect(s.heroes[0].hp).toBe(80)
    expect(s.lastHeal).toEqual({ seat: 0, amount: 40 })
    s = visit(s, [S(10)])
    expect(s.heroes[1].hp).toBe(50)
    expect(s.stats.map(st => st.healed)).toEqual([40, 10])
    expect(s.scene.phase).toBe('battle') // the boss floor is entered without a vote
  })

  it('treasure offers each hero three artifacts of their own and ends when all picked', () => {
    let s = win(withRoom(ready({ difficulty: 'easy' }, 2), 'treasure'))
    s = visit(visit(s, [LEFT]), [LEFT])
    expect(s.scene.phase).toBe('treasure')
    if (s.scene.phase !== 'treasure') throw new Error('not in treasure')
    expect(s.scene.offers.map(o => o?.length)).toEqual([3, 3])
    const offer = s.scene.offers[1]?.[2]
    s = pickTreasure(s, 1, 2)
    expect(s.heroes[1].artifacts).toEqual(['ironKnuckles', offer])
    expect(s.turn).toBe(0)
    s = pickTreasure(s, 0, 0)
    expect(s.cleared).toBe(2)
    expect(s.scene.phase).not.toBe('treasure')
  })

  // A started run (on the map after floor 1) standing in `scene`
  const at = (scene: RunState['scene'], seats = 1, gold = 0): RunState => ({
    ...win(withRoom(ready({ difficulty: 'easy' }, seats), 'fight')),
    scene,
    gold,
  })

  it('an event applies the decision most heroes voted for', () => {
    let s = at({ phase: 'event', event: 'shrine', votes: [null, null, null] }, 3, 10)
    s = voteEvent(s, 0, 1)
    s = voteEvent(s, 1, 1)
    s = voteEvent(s, 2, 0)
    expect(s.lastEvent).toMatchObject({ id: 'shrine', decision: 1 })
    expect(s.gold).toBe(40)
    expect(s.scene.phase).not.toBe('event')
  })

  it('an event refuses a decision the party cannot pay for', () => {
    const poor = at({ phase: 'event', event: 'well', votes: [null] }, 1, 10)
    expect(voteEvent(poor, 0, 0)).toBe(poor)
    const rich = voteEvent({ ...poor, gold: 30, heroes: poor.heroes.map(h => ({ ...h, hp: 20 })) }, 0, 0)
    expect(rich).toMatchObject({ gold: 5, heroes: [{ hp: 50 }] })
  })

  it("an event's item goes on the number the next dart hits: a miss throws again, a full number spills clockwise", () => {
    let s = at({ phase: 'event', event: 'forge', votes: [null] })
    s = { ...s, items: [{ number: 20, item: 'whetstoneRune' }] }
    s = voteEvent(s, 0, 1)
    expect(s.scene).toEqual({ phase: 'place', item: 'stoneWall', placed: null, fight: false })
    s = throwDart(s, MISS)
    expect(s.scene).toMatchObject({ placed: null })
    s = throwDart(s, T(20))
    expect(s.items).toContainEqual({ number: 1, item: 'stoneWall' })
    expect(s.lastEvent?.items).toEqual([{ number: 1, item: 'stoneWall' }])
    const cleared = s.cleared
    s = endVisit(s)
    expect(s.cleared).toBe(cleared + 1)
    expect(s.scene.phase).not.toBe('place')
  })

  it('a shop sells from the shared gold by rarity as often as it pays, refuses what it cannot, and a hero leaves when done', () => {
    const shop = (gold: number) =>
      at(
        {
          phase: 'treasure',
          shop: true,
          elite: false,
          then: null,
          offers: [
            ['pinCushion', 'spikedBuckler'],
            ['tinderbox', 'frostbiteDagger'],
          ],
          taken: [[], []],
        },
        2,
        gold,
      )
    expect(priceOf('pinCushion')).toBe(DUNGEON_RULES.shop.prices.common)
    expect(priceOf('ironKnuckles')).toBe(Infinity)
    expect(pickTreasure(shop(30), 0, 0)).toMatchObject({ gold: 30, turn: shop(30).turn })
    let s = pickTreasure(shop(200), 0, 0)
    expect(s).toMatchObject({ gold: 160, turn: shop(200).turn })
    expect(s.heroes[0].artifacts.at(-1)).toBe('pinCushion')
    // the hero shops on with the rest of the offer until they leave
    expect(s.scene).toMatchObject({ taken: [['pinCushion'], []], offers: [['spikedBuckler'], ['tinderbox', 'frostbiteDagger']] })
    s = pickTreasure(s, 0, 0)
    expect(s.gold).toBe(160 - priceOf('spikedBuckler'))
    // the offer is empty: the next hero shops
    expect(s).toMatchObject({
      turn: 1,
      scene: { taken: [['pinCushion', 'spikedBuckler'], []], offers: [null, ['tinderbox', 'frostbiteDagger']] },
    })
    expect(passTreasure(s, 1).scene.phase).not.toBe('treasure')

    // leaving after a purchase, with too little gold left for the rest
    s = pickTreasure(shop(60), 0, 0)
    expect(s.gold).toBe(20)
    expect(pickTreasure(s, 0, 0)).toBe(s)
    s = passTreasure(s, 0)
    expect(s).toMatchObject({ gold: 20, turn: 1, scene: { taken: [['pinCushion'], []], offers: [null, ['tinderbox', 'frostbiteDagger']] } })
  })
})

describe('the boss room', () => {
  const bossFight = (enemies: Enemy[]): RunState => {
    const s = ready()
    return {
      ...s,
      floor: s.cfg.floors,
      scene: { phase: 'battle', battle: { room: 'boss', enemies, round: 1, resolved: false, lastEnemyTurn: null } },
    }
  }
  const foe = (kind: EnemyId, uid: string, hp: number): Enemy => ({
    uid,
    kind,
    hp,
    maxHp: 600,
    burn: 0,
    power: 1,
    chilled: false,
    block: 0,
    stunned: false,
    intent: { kind: 'none', id: 'gatherPower', name: 'Gather Power' },
  })

  it('is won only once every enemy is down: the Warden and the skeletons it summoned', () => {
    // A minion in front soaks the darts; the Warden behind it is the last to fall
    let s = throwDart(bossFight([foe('skeleton', 'e1', 30), foe('dungeonWarden', 'e0', 20)]), D(19))
    expect(battleOf(s).enemies.map(e => e.hp)).toEqual([0, 20])
    s = throwDart(s, D(19))
    expect(s.scene).toEqual({ phase: 'ended', outcome: 'victory' })

    // The Warden down (Burn) with a skeleton still up: the fight goes on
    const left = visit(bossFight([foe('skeleton', 'e1', 30), foe('dungeonWarden', 'e0', 0)]), [MISS, MISS, MISS])
    expect(left.scene.phase).toBe('battle')
    expect(throwDart(left, D(19)).scene).toEqual({ phase: 'ended', outcome: 'victory' })
  })
})

describe('DEV: resolve this room', () => {
  it('wins a fight with its gold, skips treasure, rest and event, and wins the run at the boss, for no XP', () => {
    let s = devResolveRoom(ready({ floors: 5, difficulty: 'easy' }))
    expect(s).toMatchObject({ scene: { phase: 'map' }, cleared: 1, gold: 10, dev: true })
    for (let i = 0; i < 20 && s.scene.phase !== 'ended'; i++) s = s.scene.phase === 'map' ? visit(s, [LEFT]) : devResolveRoom(s)
    expect(s.scene).toEqual({ phase: 'ended', outcome: 'victory' })
    expect(s.cleared).toBe(5)
    expect(runSummary(s).xp).toBe(0)
    expect(devResolveRoom(s)).toBe(s)
  })
})

describe('a whole run', () => {
  it('reaches victory with good darts and is the same every time for a seed', () => {
    const a = autoplay(ready({ floors: 5, difficulty: 'easy' }, 1, 42), [D(19), D(19), D(19)])
    expect(a.scene).toEqual({ phase: 'ended', outcome: 'victory' })
    expect(a.cleared).toBe(5)
    const summary = runSummary(a)
    expect(summary.path.map(r => r.type).at(-1)).toBe('boss')
    expect(summary.path).toHaveLength(5)
    expect(summary.heroes[0].damageByFloor).toHaveLength(5)
    // Easy, 5 floors, won with no DEV shortcut: the rooms below the boss, its elites and the boss
    expect(a.dev).toBe(false)
    expect(summary.xp).toBeGreaterThanOrEqual(130)
    expect(autoplay(ready({ floors: 5, difficulty: 'easy' }, 1, 42), [D(19), D(19), D(19)])).toEqual(a)
  })

  it('ends in defeat when nothing hits', () => {
    const s = autoplay(ready({ difficulty: 'expert' }, 2, 3), [MISS, MISS, MISS])
    expect(s.scene).toEqual({ phase: 'ended', outcome: 'defeat' })
    expect(s.heroes.every(h => h.hp === 0)).toBe(true)
  })
})

describe('fight rewards', () => {
  // A won fight in a room of this type; `heroes` hold what the party already has
  const wonIn = (room: 'fight' | 'elite' | 'boss', seed = 1, seats = 1): RunState => {
    const s = ready({ difficulty: 'easy' }, seats, seed)
    if (s.scene.phase !== 'battle') throw new Error('not in a fight')
    return win(withRoom({ ...s, scene: { phase: 'battle', battle: { ...s.scene.battle, room } } }, 'fight'))
  }

  it('an elite win leads to a free artifact pick for every living hero, then on', () => {
    const s = wonIn('elite', 1, 2)
    expect(s.scene).toMatchObject({ phase: 'treasure', shop: false, elite: true, then: null })
    expect(s.gold).toBe(30)
    expect(s.lastReward).toMatchObject({ artifact: true, item: null })
    const done = pickTreasure(passTreasure(s, 0), 1, 0)
    expect(done.scene.phase).toBe('map')
    expect(done.earned).toEqual({ items: 0, artifacts: 1 })
    expect(done.heroes[1].artifacts.length).toBe(s.heroes[1].artifacts.length + 1)
  })

  it('an elite offer has an uncommon-or-better artifact, no repeats, nothing the hero holds and no class artifact', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = wonIn('elite', seed)
      if (s.scene.phase !== 'treasure') throw new Error('no offer')
      const offer = s.scene.offers[0] ?? []
      expect(offer).toHaveLength(DUNGEON_RULES.offerSize)
      expect(new Set(offer).size).toBe(offer.length)
      expect(offer.some(a => roster[a].rarity !== 'common')).toBe(true)
      for (const a of offer) {
        expect(isClassArtifact(a)).toBe(false)
        expect(s.heroes[0].artifacts).not.toContain(a)
      }
    }
  })

  it('a downed hero gets no offer', () => {
    const s = ready({ difficulty: 'easy' }, 2)
    if (s.scene.phase !== 'battle') throw new Error('not in a fight')
    const downed = {
      ...s,
      heroes: s.heroes.map(h => (h.seat === 1 ? { ...h, hp: 0 } : h)),
      scene: { phase: 'battle' as const, battle: { ...s.scene.battle, room: 'elite' as const } },
    }
    const won = win(withRoom(downed, 'fight'))
    expect(won.scene).toMatchObject({ phase: 'treasure', offers: [expect.any(Array), null] })
  })

  it('a regular fight and the boss give no artifact pick; the boss ends the run and drops nothing', () => {
    setDrops({ fight: 1, elite: 1, boss: 1 })
    expect(wonIn('fight').scene.phase).toBe('place')
    const boss = wonIn('boss')
    expect(boss.scene).toEqual({ phase: 'ended', outcome: 'victory' })
    expect(boss.earned).toEqual({ items: 0, artifacts: 0 })
  })

  it('the item chance is 0 or 1 at the edges and the roll is the same for the same seed', () => {
    setDrops({ fight: 0 })
    const none = wonIn('fight')
    expect(none.scene.phase).toBe('map')
    expect(none.lastReward?.item).toBeNull()
    setDrops({ fight: 1 })
    const some = wonIn('fight')
    expect(some.scene).toMatchObject({ phase: 'place', placed: null, fight: true })
    expect(some.lastReward?.item).toBe((some.scene as { item: string }).item)
    expect(some.earned.items).toBe(1)
    expect(wonIn('fight').scene).toEqual(some.scene)
  })

  it('chains gold, then the elite artifact pick, then the item placement', () => {
    setDrops({ elite: 1 })
    let s = wonIn('elite')
    expect(s.gold).toBeGreaterThan(0)
    expect(s.scene).toMatchObject({ phase: 'treasure', elite: true, then: expect.any(String) })
    s = passTreasure(s, 0)
    expect(s.scene).toMatchObject({ phase: 'place', fight: true })
    s = endVisit(throwDart(s, T(20)))
    expect(s.scene.phase).toBe('map')
    expect(s.items).toHaveLength(1)
    expect(runSummary(s).earned).toEqual({ items: 1, artifacts: 0 })
  })

  it('a fight without a drop just finishes', () => {
    const s = wonIn('fight')
    expect(s.scene.phase).toBe('map')
    expect(s.cleared).toBe(1)
  })
})
