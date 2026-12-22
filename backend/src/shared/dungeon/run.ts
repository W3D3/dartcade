// A run as a pure state machine. Its scene says where the party is (setup, map, battle, treasure, rest,
// event, ended) and holds only that scene's data. Darts arrive one by one (in a fight each resolves as
// it lands) and a visit ends with the takeout; choices (class, treasure pick, event vote) arrive
// between visits. All randomness comes from the generator position stored in `rng`.
import { ARTIFACTS, offeredIds, type ArtifactRoster } from './content/artifacts.js'
import { CLASSES, isClassId, modifiersOf } from './content/classes.js'
import { DEFAULT_CONTENT, type DungeonContent } from './content/overrides.js'
import { costOf, EVENTS, EVENT_IDS, type Decision, type EventId, type Outcome } from './content/events.js'
import { encounterPool, isBattleRoom, type BattleRoom } from './content/rooms.js'
import { enemyTurn, planIntents, type EnemyTurnLog } from './enemyTurn.js'
import { clockwise, pointOf, sideOf, type Hit, type Pt, type Ring, type Side } from './hit.js'
import { generateMap, roomsAbove, tally, type DungeonMap, type MapRoom } from './map.js'
import {
  extendTrace,
  noEnemyLeft,
  dealt,
  resolveAfterVisit,
  resolveDart,
  startTrace,
  type FieldResult,
  type Trace,
  type TraceDart,
} from './resolve.js'
import { DUNGEON_RULES, enemyScale, roundTo, rulesOf, type DungeonConfig, type Rules } from './rules.js'
import { alive, spawnEnemies, type Enemy, type Hero, type PlacedItem } from './state.js'
import { drawFrom, pick, type Rng } from '../rng.js'

export type Battle = {
  room: BattleRoom
  enemies: Enemy[]
  round: number
  /** The open visit is over (its last dart, or no enemy left) and its after-visit triggers fired; the takeout only passes the turn. */
  resolved: boolean
  lastEnemyTurn: EnemyTurnLog | null
}

export type Scene =
  | { phase: 'setup' }
  /** `votes`: the half each hero's one dart landed in; `darts`: where it landed (the vote's dart only, `pointOf`). */
  | { phase: 'map'; votes: (Side | null)[]; darts: (Pt | null)[] }
  | { phase: 'battle'; battle: Battle }
  /**
   * Each seat's artifacts to pick from; null once picked or passed (or for a downed hero), `taken` what each took, in order. In a shop
   * each costs gold (rules.shop.prices) and a hero buys as many as the gold pays for, each leaving the offer, until they leave (pass).
   * `elite`: the reward of a won elite fight; `then`: the segment item that same fight dropped, placed once every pick is made.
   */
  | { phase: 'treasure'; offers: (string[] | null)[]; shop: boolean; taken: string[][]; elite: boolean; then: string | null }
  /** An event or a won fight gave a segment item: the next dart's number takes it (`placed`), the takeout moves on. */
  | { phase: 'place'; item: string; placed: PlacedItem | null; fight: boolean }
  | { phase: 'rest' }
  | { phase: 'event'; event: EventId; votes: (number | null)[] }
  | { phase: 'ended'; outcome: 'victory' | 'defeat' }

export type Phase = Scene['phase']

/** A hero's numbers for the run summary. */
export type SeatStats = {
  damage: number
  bestVisit: number
  /** HP their effects (and their rest) restored, across the party. */
  healed: number
  /** Block their effects gave, across the party. */
  blocked: number
  bestDart: { number: number; ring: Ring; damage: number } | null
  /** Damage per floor, from floor 1. */
  damageByFloor: number[]
}

/** The run's best visit, for the summary. */
export type BestVisit = { seat: number; darts: { number: number; ring: Ring }[]; damage: number; enemy: string | null }

/** What the last event did, for the screen; `cleared` is the run's rooms cleared once it was over, so it is news until another room is. */
export type EventResult = {
  id: EventId
  decision: number
  cleared: number
  items: PlacedItem[]
  artifacts: { seat: number; artifact: string }[]
}

export type RunState = {
  cfg: DungeonConfig
  /** The content the run plays with (segment items, the start board): the code's, or an admin's saved set. */
  content: DungeonContent
  /** The generator's position (`drawFrom` in shared/rng.ts). */
  rng: number
  map: DungeonMap
  /** The floor the party is on (1-based); 0 before the first room. */
  floor: number
  /** The lane of the room the party is in; null before the first room. */
  room: number | null
  /** The lane of the room taken on each floor, from floor 1. */
  path: number[]
  /** Rooms finished. */
  cleared: number
  scene: Scene
  /** The seat that is up (in setup, treasure and event: the first who still has to choose). */
  turn: number
  /** Every seat in the order the party acts: the seat order until a map vote sets it by the darts' distance to the bull (closest first), then kept until the next vote. */
  order: number[]
  heroes: Hero[]
  /** Shared by the party. */
  gold: number
  items: PlacedItem[]
  /** The open visit's darts. */
  visit: Hit[]
  /** The open visit's trace from its first dart on; until then the visit before. */
  trace: Trace | null
  lastEvent: EventResult | null
  lastHeal: { seat: number; amount: number } | null
  /** What the last won fight gave (gold, an elite's artifact pick, a dropped segment item's id); `cleared` as in EventResult, so it is news until another room is cleared. */
  lastReward: { gold: number; artifact: boolean; item: string | null; cleared: number } | null
  /** What fights gave the run, for the summary: segment items dropped, artifacts taken from elites. */
  earned: { items: number; artifacts: number }
  stats: SeatStats[]
  best: BestVisit | null
  /** A DEV shortcut (devResolveRoom) resolved a room: the run pays no XP. */
  dev: boolean
}

// Runs `fn` with the state's generator; returns its result and where the generator stopped
function withRng<T>(s: RunState, fn: (rng: Rng) => T): [T, number] {
  const g = drawFrom(s.rng)
  const value = fn(g.rng)
  return [value, g.position()]
}

const living = (s: RunState) => s.order.map(seat => s.heroes[seat]).filter(alive)
const firstLiving = (s: RunState) => living(s)[0]?.seat ?? 0

/** The next living seat after `seat` in the party's order; `wrapped` when the round is over. */
function nextLiving(s: RunState, seat: number): { seat: number; wrapped: boolean } {
  const later = living(s).find(h => s.order.indexOf(h.seat) > s.order.indexOf(seat))
  return later ? { seat: later.seat, wrapped: false } : { seat: firstLiving(s), wrapped: true }
}

/** A new run in setup: the heroes pick classes, then the host starts it (`beginRun`). Difficulty and length are the lobby's config. */
export function startRun(cfg: DungeonConfig, seats: number, seed: number, content: DungeonContent = DEFAULT_CONTENT): RunState {
  const startHp = rulesOf(cfg).startHp
  const perSeat = <T>(value: () => T) => Array.from({ length: seats }, value)
  return {
    cfg,
    content,
    rng: seed >>> 0,
    map: { lanes: rulesOf(cfg).map.lanes, floors: [] },
    floor: 0,
    room: null,
    path: [],
    cleared: 0,
    scene: { phase: 'setup' },
    turn: 0,
    order: perSeat(() => 0).map((_, seat) => seat),
    heroes: perSeat(() => null).map((_, seat) => ({
      seat,
      classId: null,
      healSegment: null,
      hp: startHp,
      maxHp: startHp,
      block: 0,
      artifacts: [],
    })),
    gold: 0,
    items: [],
    visit: [],
    trace: null,
    lastEvent: null,
    lastHeal: null,
    lastReward: null,
    earned: { items: 0, artifacts: 0 },
    stats: perSeat(() => ({ damage: 0, bestVisit: 0, healed: 0, blocked: 0, bestDart: null, damageByFloor: [] })),
    best: null,
    dev: false,
  }
}

/** The host starts the run once every hero has a class: the map is drawn, the content's start items are placed and the party stands below floor 1. */
export function beginRun(s: RunState): RunState {
  if (s.scene.phase !== 'setup' || s.heroes.some(h => h.classId === null)) return s
  const startHp = rulesOf(s.cfg).startHp
  const heroes = s.heroes.map(h => {
    const maxHp = Math.round(startHp * (modifiersOf(h.classId).maxHp ?? 1))
    return { ...h, hp: maxHp, maxHp }
  })
  const [map, rng] = withRng(s, r => generateMap(s.cfg.floors, r, rulesOf(s.cfg)))
  const grant = s.cfg.grant
  if (grant === undefined || !Object.hasOwn(s.content.artifacts, grant))
    return toMap({ ...s, rng, map, heroes, items: [...s.content.board] })
  const granted = heroes.map(h => (h.seat === 0 && !h.artifacts.includes(grant) ? { ...h, artifacts: [...h.artifacts, grant] } : h))
  return toMap({ ...s, rng, map, heroes: granted, items: [...s.content.board], dev: true })
}

/** A hero picks a class nobody else has (again, until the run starts) and gets its starting artifact; the Healer names its number. */
export function pickClass(s: RunState, seat: number, classId: string, healSegment: number | null): RunState {
  if (s.scene.phase !== 'setup' || !s.heroes[seat] || !isClassId(classId)) return s
  const heals = classId === 'healer'
  if (heals && !(healSegment !== null && Number.isInteger(healSegment) && healSegment >= 1 && healSegment <= 20)) return s
  if (s.heroes.some(h => h.seat !== seat && h.classId === classId)) return s
  const picked = (h: Hero): Hero => ({
    ...h,
    classId,
    healSegment: heals ? healSegment : null,
    artifacts: [CLASSES[classId].artifact],
  })
  const heroes = s.heroes.map(h => (h.seat === seat ? picked(h) : h))
  const waiting = heroes.find(h => h.classId === null)
  return { ...s, heroes, turn: waiting?.seat ?? s.turn }
}

// To the map: with only one way up (floor 1, the boss, a room on the edge) the party goes there without a vote
function toMap(s: RunState): RunState {
  const base: RunState = {
    ...s,
    scene: { phase: 'map', votes: s.heroes.map(() => null), darts: s.heroes.map(() => null) },
    turn: firstLiving(s),
    visit: [],
  }
  const ways = Object.values(roomsAbove(s.map, s.floor, s.room))
  return ways.length === 1 ? enterRoom(base, ways[0]) : base
}

const finishRoom = (s: RunState): RunState => toMap({ ...s, cleared: s.cleared + 1 })

function enterRoom(s: RunState, room: MapRoom): RunState {
  const floor = s.floor + 1
  const at: RunState = { ...s, floor, room: room.lane, path: [...s.path, room.lane], turn: firstLiving(s), visit: [], lastHeal: null }
  const type = room.type
  if (isBattleRoom(type)) {
    const [enemies, rng] = withRng(at, r => {
      const pool = encounterPool(type, floor, s.content.enemies)
      const scale = enemyScale(s.heroes.length, floor, s.cfg.difficulty, rulesOf(s.cfg))
      return planIntents(spawnEnemies(pool[pick(r, pool.length)], scale, s.content.enemies), 1, r, s.content.enemies)
    })
    return {
      ...at,
      rng,
      trace: null,
      scene: { phase: 'battle', battle: { room: type, enemies, round: 1, resolved: false, lastEnemyTurn: null } },
    }
  }
  switch (type) {
    case 'treasure':
    case 'shop': {
      const shop = type === 'shop'
      const size = shop ? rulesOf(s.cfg).shop.offerSize : rulesOf(s.cfg).offerSize
      const [offers, rng] = withRng(at, r =>
        at.heroes.map(h => (alive(h) ? drawArtifacts(r, at.content.artifacts, h.artifacts, size) : [])),
      )
      const open = offers.map(o => (o.length > 0 ? o : null))
      const first = open.findIndex(o => o !== null)
      const taken = at.heroes.map((): string[] => [])
      return first < 0
        ? finishRoom({ ...at, rng })
        : { ...at, rng, turn: first, scene: { phase: 'treasure', offers: open, shop, taken, elite: false, then: null } }
    }
    case 'rest':
      return { ...at, scene: { phase: 'rest' } }
    case 'event': {
      const [event, rng] = withRng(at, r => EVENT_IDS[pick(r, EVENT_IDS.length)])
      return { ...at, rng, scene: { phase: 'event', event, votes: at.heroes.map(() => null) } }
    }
  }
}

// Up to n artifacts the hero doesn't own yet, without repeats; the first `better` come from the uncommon and above while any are left
function drawArtifacts(rng: Rng, roster: ArtifactRoster, owned: readonly string[], n: number, better = 0): string[] {
  const pool = offeredIds(roster).filter(id => !owned.includes(id))
  const out: string[] = []
  while (out.length < n && pool.length > 0) {
    const uncommonUp = out.length < better ? pool.filter(id => roster[id].rarity !== 'common') : []
    const from = uncommonUp.length > 0 ? uncommonUp : pool
    const id = from[pick(rng, from.length)]
    out.push(...pool.splice(pool.indexOf(id), 1))
  }
  return out
}

/** A dart of the open visit. */
export function throwDart(s: RunState, hit: Hit): RunState {
  const darts = rulesOf(s.cfg).dartsPerVisit
  if (s.visit.length >= darts) return s
  const scene = s.scene
  const visit = [...s.visit, hit]
  switch (scene.phase) {
    // The first dart on a half is the hero's vote; the visit's other darts don't count
    case 'map': {
      if (scene.votes[s.turn] !== null) return s
      const side = sideOf(hit)
      if (!side) return { ...s, visit, scene }
      const put = <T>(list: (T | null)[], value: T) => list.map((v, i) => (i === s.turn ? value : v))
      return { ...s, visit, scene: { ...scene, votes: put(scene.votes, side), darts: put(scene.darts, pointOf(hit)) } }
    }
    case 'rest':
      return { ...s, visit }
    // The first dart that scores places the item; a miss throws again
    case 'place': {
      if (scene.placed || hit.ring === 'miss') return { ...s, visit }
      const number = freeNumber(s.items, hit.number, rulesOf(s.cfg).slotsPerNumber)
      if (number === null) return { ...s, visit }
      const placed = { number, item: scene.item }
      const lastEvent = s.lastEvent && { ...s.lastEvent, items: [...s.lastEvent.items, placed] }
      return { ...s, visit, items: [...s.items, placed], lastEvent, scene: { ...scene, placed } }
    }
    case 'battle':
      return scene.battle.resolved ? s : landDart(s, scene.battle, hit)
    default:
      return s
  }
}

/** A new visit opens (the board's visit.opened). */
export function openVisit(s: RunState): RunState {
  const scene =
    s.scene.phase === 'battle' && s.scene.battle.resolved ? { ...s.scene, battle: { ...s.scene.battle, resolved: false } } : s.scene
  return s.visit.length === 0 && scene === s.scene ? s : { ...s, visit: [], scene }
}

// The open visit's trace; before its first dart the state still holds the visit before
const visitTrace = (s: RunState, battle: Battle): Trace => (s.visit.length > 0 && s.trace ? s.trace : startTrace(s.turn, battle.enemies))

const fieldOf = (s: RunState, battle: Battle) => ({
  seat: s.turn,
  heroes: s.heroes,
  enemies: battle.enemies,
  items: s.items,
  gold: s.gold,
  content: s.content,
})

// A dart lands: it resolves at once against the front enemy, so the next dart already aims at the
// next one after a kill. The visit is over at its last dart or once no enemy is left.
function landDart(s: RunState, battle: Battle, hit: Hit): RunState {
  const trace = visitTrace(s, battle)
  const visit = [...s.visit, hit]
  const r = resolveDart({ ...fieldOf(s, battle), visit, dealt: trace.darts.map(d => d.damage) })
  const landed = { ...battle, enemies: r.enemies }
  const next = applied({ ...s, visit }, landed, r, trace, extendTrace(trace, r.enemies, [r.dart], []), r.dart)
  return visit.length === rulesOf(s.cfg).dartsPerVisit || noEnemyLeft(r.enemies) ? finishVisit(next, landed) : next
}

// The visit is over: the after-visit triggers fire, the visit counts for the summary and a battle stays
// in its scene with the visit resolved
function finishVisit(s: RunState, battle: Battle): RunState {
  const from = visitTrace(s, battle)
  const r = resolveAfterVisit({ ...fieldOf(s, battle), visit: s.visit, target: from.darts.at(-1)?.target ?? null })
  const trace = extendTrace(from, r.enemies, [], r.steps)
  const done = applied(s, { ...battle, enemies: r.enemies, resolved: true }, r, from, trace, null)
  const resolved: RunState = {
    ...done,
    stats: done.stats.map((st, i) => (i === s.turn ? { ...st, bestVisit: Math.max(st.bestVisit, dealt(trace)) } : st)),
    best: dealt(trace) > (s.best?.damage ?? 0) ? bestOf(trace, battle) : s.best,
  }
  // The boss room's last enemy (the boss or a minion it summoned) ends the run at once: the deciding visit waits for Finish, not the takeout
  return battle.room === 'boss' && !r.enemies.some(alive) ? winFight(resolved, 'boss') : resolved
}

// The field after a dart or the after-visit triggers (the trace grew from `from`), and the thrower's numbers for the summary
function applied(s: RunState, battle: Battle, r: FieldResult, from: Trace, trace: Trace, dart: TraceDart | null): RunState {
  const damage = dealt(trace) - dealt(from)
  return {
    ...s,
    heroes: r.heroes,
    gold: r.gold,
    trace,
    stats: s.stats.map((st, i) => (i === s.turn ? credit(st, s.floor, damage, r, dart) : st)),
    scene: { phase: 'battle', battle },
  }
}

/** The HP a dart took off its target: its rolled damage minus the overkill. */
const lost = (d: TraceDart): number => d.hpBefore - d.hpAfter

function credit(st: SeatStats, floor: number, damage: number, r: FieldResult, dart: TraceDart | null): SeatStats {
  const byFloor = Array.from({ length: Math.max(st.damageByFloor.length, floor) }, (_, i) => st.damageByFloor[i] ?? 0)
  byFloor[floor - 1] += damage
  return {
    ...st,
    damage: st.damage + damage,
    healed: st.healed + r.healed,
    blocked: st.blocked + r.blocked,
    bestDart: dart && lost(dart) > (st.bestDart?.damage ?? 0) ? { number: dart.number, ring: dart.ring, damage: lost(dart) } : st.bestDart,
    damageByFloor: byFloor,
  }
}

const bestOf = (trace: Trace, battle: Battle): BestVisit => ({
  seat: trace.seat,
  darts: trace.darts.map(d => ({ number: d.number, ring: d.ring })),
  damage: dealt(trace),
  enemy: battle.enemies.find(e => e.uid === trace.darts[0]?.target)?.kind ?? null,
})

/** The party's order after a vote: closest dart to the bull first, ties keep the order before; the fallen go last. */
export function orderByDistance(s: RunState, darts: readonly (Pt | null)[]): number[] {
  // Rounded to 0.1 mm so two darts of one ring tie exactly whatever their angle's float error
  const dist = (seat: number) => Math.round(Math.hypot(darts[seat]?.x ?? Infinity, darts[seat]?.y ?? 0) * 1e4)
  const before = (seat: number) => s.order.indexOf(seat)
  const up = living(s).map(h => h.seat)
  return [...up.sort((a, b) => dist(a) - dist(b) || before(a) - before(b)), ...s.order.filter(seat => !up.includes(seat))]
}

/** The open visit ends (the takeout, or Next). */
export function endVisit(s: RunState): RunState {
  const done: RunState = { ...s, visit: [] }
  const scene = s.scene
  switch (scene.phase) {
    case 'map': {
      if (scene.votes[s.turn] === null) return done
      const waiting = living(s).find(h => scene.votes[h.seat] === null)
      if (waiting) return { ...done, turn: waiting.seat }
      const [side, rng] = withRng(s, r =>
        tally(
          living(s).flatMap(h => scene.votes[h.seat] ?? []),
          r,
        ),
      )
      const room = roomsAbove(s.map, s.floor, s.room)[side]
      return room ? enterRoom({ ...done, rng, order: orderByDistance(s, scene.darts) }, room) : done
    }
    case 'rest': {
      const hero = s.heroes[s.turn]
      const amount = Math.min(
        hero.maxHp - hero.hp,
        s.visit.reduce((n, h) => n + h.score, 0),
      )
      const heroes = s.heroes.map(h => (h.seat === s.turn ? { ...h, hp: h.hp + amount } : h))
      const stats = s.stats.map((st, i) => (i === s.turn ? { ...st, healed: st.healed + amount } : st))
      const rested: RunState = { ...done, heroes, stats, lastHeal: { seat: s.turn, amount } }
      const next = nextLiving(rested, s.turn)
      return next.wrapped ? finishRoom(rested) : { ...rested, turn: next.seat }
    }
    case 'place':
      return scene.placed ? finishRoom(done) : done
    case 'battle': {
      const resolved = scene.battle.resolved ? s : finishVisit(s, scene.battle)
      return resolved.scene.phase === 'battle'
        ? afterVisit({ ...resolved, visit: [] }, { ...resolved.scene.battle, resolved: false })
        : resolved
    }
    default:
      return done
  }
}

// After a hero's visit: the fight may be won, else the next hero throws or the enemies act
function afterVisit(s: RunState, battle: Battle): RunState {
  if (!battle.enemies.some(alive)) return winFight(s, battle.room)
  const next = nextLiving(s, s.turn)
  if (!next.wrapped) return { ...s, turn: next.seat, scene: { phase: 'battle', battle } }
  const [turn, rng] = withRng(s, r => enemyTurn(s.heroes, battle.enemies, battle.round, rulesOf(s.cfg), r, s.content.enemies))
  const acted: RunState = { ...s, rng, heroes: turn.heroes }
  if (!turn.enemies.some(alive)) return winFight(acted, battle.room)
  if (!turn.heroes.some(alive)) return { ...acted, scene: { phase: 'ended', outcome: 'defeat' } }
  const round: Battle = { ...battle, enemies: turn.enemies, round: battle.round + 1, lastEnemyTurn: turn.log }
  return { ...acted, turn: firstLiving(acted), scene: { phase: 'battle', battle: round } }
}

// A won fight pays in this order: gold at once, an elite's artifact pick, then the dropped item's placement
function winFight(s: RunState, room: BattleRoom): RunState {
  if (room === 'boss') return { ...s, cleared: s.cleared + 1, scene: { phase: 'ended', outcome: 'victory' } }
  const rules = rulesOf(s.cfg)
  const pay = rules.gold[room]
  // Paid to the nearest 5, like every number the screen shows
  const gold = roundTo(pay.base + pay.perFloor * s.floor, 5)
  const elite = room === 'elite'
  const itemIds = Object.keys(s.content.items)
  const [[item, offers], rng] = withRng(s, r => {
    const dropped = itemIds.length > 0 && r() < rules.itemDrop[room] ? itemIds[pick(r, itemIds.length)] : null
    const open = elite
      ? s.heroes.map(h => (alive(h) ? drawArtifacts(r, s.content.artifacts, h.artifacts, rules.offerSize, rules.eliteBetter) : []))
      : []
    return [dropped, open.map(o => (o.length > 0 ? o : null))] as const
  })
  const first = offers.findIndex(o => o !== null)
  const paid: RunState = {
    ...s,
    rng,
    gold: s.gold + gold,
    lastReward: { gold, artifact: first >= 0, item, cleared: s.cleared + 1 },
    earned: { ...s.earned, items: s.earned.items + (item ? 1 : 0) },
  }
  if (first >= 0) {
    const taken = s.heroes.map((): string[] => [])
    return { ...paid, turn: first, visit: [], scene: { phase: 'treasure', offers, shop: false, taken, elite: true, then: item } }
  }
  return afterPicks(paid, item)
}

// The reward's artifact picks are over: the dropped item goes on the board, else the room is done
const afterPicks = (s: RunState, item: string | null): RunState =>
  item ? { ...s, turn: firstLiving(s), visit: [], scene: { phase: 'place', item, placed: null, fight: true } } : finishRoom(s)

/** What an artifact costs in a shop; a class artifact is never for sale. */
export function priceOf(artifact: string, rules: Rules = DUNGEON_RULES, roster: ArtifactRoster = ARTIFACTS): number {
  const rarity = roster[artifact].rarity
  return rarity === 'class' ? Infinity : rules.shop.prices[rarity]
}

/**
 * A hero takes one artifact of their offer; in a shop the party's gold pays for it, and it must hold enough.
 * A treasure's pick ends the hero's turn; a shop's purchase leaves the offer and the hero shops on until they leave.
 */
export function pickTreasure(s: RunState, seat: number, index: number): RunState {
  const scene = s.scene
  if (scene.phase !== 'treasure') return s
  const offer = scene.offers.at(seat)
  const artifact = offer?.at(index)
  if (!offer || !artifact) return s
  const price = scene.shop ? priceOf(artifact, rulesOf(s.cfg), s.content.artifacts) : 0
  if (price > s.gold) return s
  const heroes = s.heroes.map(h => (h.seat === seat ? { ...h, artifacts: [...h.artifacts, artifact] } : h))
  const paid: RunState = {
    ...s,
    heroes,
    gold: s.gold - price,
    earned: scene.elite ? { ...s.earned, artifacts: s.earned.artifacts + 1 } : s.earned,
  }
  const taken = scene.taken.map((t, i) => (i === seat ? [...t, artifact] : t))
  const left = offer.filter((_, i) => i !== index)
  if (scene.shop && left.length > 0)
    return { ...paid, scene: { ...scene, taken, offers: scene.offers.map((o, i) => (i === seat ? left : o)) } }
  return nextOffer(paid, { ...scene, taken }, seat)
}

/** A hero takes nothing (more) from their offer: a treasure's Take nothing, a shop's Leave shop. */
export function passTreasure(s: RunState, seat: number): RunState {
  const scene = s.scene
  return scene.phase === 'treasure' && scene.offers.at(seat) ? nextOffer(s, scene, seat) : s
}

// The seat's offer is done: the next seat with one chooses, or the room is over
function nextOffer(s: RunState, scene: Extract<Scene, { phase: 'treasure' }>, seat: number): RunState {
  const offers = scene.offers.map((o, i) => (i === seat ? null : o))
  const waiting = offers.findIndex(o => o !== null)
  return waiting < 0 ? afterPicks(s, scene.then) : { ...s, turn: waiting, scene: { ...scene, offers } }
}

/** The number an item hit on `number` goes on: that one, else the next one clockwise with a free slot; null when the board is full. */
function freeNumber(items: readonly PlacedItem[], number: number, slots: number): number | null {
  const free = (n: number) => items.filter(p => p.number === n).length < slots
  if (free(number)) return number
  // A full bull spills onto the 20, a full number onto the next one clockwise
  for (let n = number === 25 ? 20 : clockwise(number), i = 0; n !== null && i < 20; n = clockwise(n), i++) if (free(n)) return n
  return null
}

/**
 * DEV, until every room has its screen: the room is over as if the party got through it. A fight is
 * won (gold paid, the boss ends the run in victory); treasure, rest and event are skipped. The run
 * pays no XP after it.
 */
export function devResolveRoom(s: RunState): RunState {
  switch (s.scene.phase) {
    case 'battle': {
      const battle: Battle = { ...s.scene.battle, enemies: s.scene.battle.enemies.map(e => ({ ...e, hp: 0 })) }
      return winFight({ ...s, visit: [], dev: true, scene: { phase: 'battle', battle } }, battle.room)
    }
    case 'treasure':
    case 'rest':
    case 'event':
    case 'place':
      return finishRoom({ ...s, visit: [], dev: true })
    default:
      return s
  }
}

/** A hero votes for one of the event's decisions; once every living hero voted, the winner applies. */
export function voteEvent(s: RunState, seat: number, decision: number): RunState {
  const scene = s.scene
  if (scene.phase !== 'event' || !s.heroes.at(seat) || !alive(s.heroes[seat])) return s
  if (!Number.isInteger(decision) || decision < 0 || decision >= EVENTS[scene.event].decisions.length) return s
  if (costOf(decisionOf(scene.event, decision)) > s.gold) return s
  const votes = scene.votes.map((v, i) => (i === seat ? decision : v))
  const waiting = living(s).find(h => votes[h.seat] === null)
  if (waiting) return { ...s, turn: waiting.seat, scene: { ...scene, votes } }
  const [[chosen, result], rng] = withRng(s, r => {
    const won = tally(
      living(s).flatMap(h => votes[h.seat] ?? []),
      r,
    )
    return [won, applyOutcomes(s, scene.event, won, r)] as const
  })
  const item = decisionOf(scene.event, chosen).outcomes.find(o => o.kind === 'item')
  return item
    ? { ...result, rng, turn: firstLiving(result), scene: { phase: 'place', item: item.item, placed: null, fight: false } }
    : finishRoom({ ...result, rng })
}

const decisionOf = (id: EventId, decision: number): Decision => EVENTS[id].decisions[decision]

function applyOutcomes(s: RunState, id: EventId, decision: number, rng: Rng): RunState {
  const outcomes: readonly Outcome[] = decisionOf(id, decision).outcomes
  const result: EventResult = { id, decision, cleared: s.cleared + 1, items: [], artifacts: [] }
  let next: RunState = s
  for (const o of outcomes) {
    switch (o.kind) {
      case 'gold':
        next = { ...next, gold: Math.max(0, next.gold + o.value) }
        break
      // An event never downs a hero
      case 'hp':
        next = { ...next, heroes: next.heroes.map(h => (alive(h) ? { ...h, hp: Math.max(1, Math.min(h.maxHp, h.hp + o.value)) } : h)) }
        break
      case 'artifact':
        next = {
          ...next,
          heroes: next.heroes.map(h => {
            const artifact = alive(h) ? drawArtifacts(rng, next.content.artifacts, h.artifacts, 1).at(0) : undefined
            if (!artifact) return h
            result.artifacts.push({ seat: h.seat, artifact })
            return { ...h, artifacts: [...h.artifacts, artifact] }
          }),
        }
        break
      // Placed by a dart in the place scene
      case 'item':
        break
    }
  }
  return { ...next, lastEvent: result }
}
