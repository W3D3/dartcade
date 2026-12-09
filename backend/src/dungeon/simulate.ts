// Bot-played Dungeon runs on draft content, for the admin content pages' Simulate and for balancing.
// The runs fold the game's own reducers (shared/dungeon/run.ts); the bot throws like the X01 bots
// (bots/accuracy.ts): a Gaussian spread around its aim, sized for a 3-dart average. In a fight each
// dart aims where the engine says it does the most (damage, Burn, heal, block) for this hero against
// the front enemy, so every class plays to its strength; the Healer names the 20. On the map the
// party heads for fights, or a rest once it is down to half its HP; it takes the rarest artifact it can pay for (treasure, shop and an elite's reward) and
// votes the first decision of an event it can pay for; a rest, and the dart that places an item, aims at the treble 20.
import { pointFor, throwAt } from '../bots/accuracy.js'
import type { ClassId } from '../shared/dungeon/content/classes.js'
import type { DungeonContent } from '../shared/dungeon/content/overrides.js'
import { defencesAt } from '../shared/dungeon/content/enemies.js'
import type { RoomType } from '../shared/dungeon/content/rooms.js'
import { costOf, EVENTS } from '../shared/dungeon/content/events.js'
import { hitOf, type Hit } from '../shared/dungeon/hit.js'
import { roomsAbove } from '../shared/dungeon/map.js'
import { resolveDart } from '../shared/dungeon/resolve.js'
import { DUNGEON_RULES, enemyScale, type Difficulty, type DungeonConfig } from '../shared/dungeon/rules.js'
import { alive, spawnEnemies } from '../shared/dungeon/state.js'
import { planIntents } from '../shared/dungeon/enemyTurn.js'
import type { BattleRoom, Encounter } from '../shared/dungeon/content/rooms.js'
import {
  beginRun,
  endVisit,
  openVisit,
  pickClass,
  passTreasure,
  pickTreasure,
  priceOf,
  startRun,
  throwDart,
  voteEvent,
  type Battle,
  type RunState,
} from '../shared/dungeon/run.js'
import { sigmaForAverage } from '../shared/botLevels.js'
import { seededRng, type Rng } from '../shared/rng.js'

export const SIM_LIMITS = { runs: 200, party: 4, logLines: 300 } as const

export type SimInput = {
  content: DungeonContent
  runs: number
  party: number
  difficulty: Difficulty
  floors: DungeonConfig['floors']
  /** The bots' 3-dart average. */
  average: number
  seed: number
  /** One per seat; by default the party takes the classes in their order, the Healer last. */
  classes?: ClassId[]
  /** An artifact the first hero starts with besides their class's (the Artifacts tab's test: what it is worth). */
  grant?: string
}

export type SimResult = {
  runs: number
  victories: number
  /** Means over the runs. */
  cleared: number
  fights: number
  roundsPerFight: number
  damageTaken: number
  /** HP left across the party at the end, victories and defeats alike. */
  hpLeft: number
  /** The first run, visit by visit. */
  log: string[]
}

/** One run's numbers. `visits`: per seat, per front enemy kind, the HP its visits took off the enemies. */
export type RunStats = {
  victory: boolean
  floor: number
  cleared: number
  fights: number
  rounds: number
  damageTaken: number
  hpLeft: number
  healed: number[]
  visits: Record<string, { visits: number; dealt: number }>[]
}

const DEFAULT_CLASSES: ClassId[] = ['brawler', 'archer', 'mage', 'guardian', 'healer']
const HEAL_SEGMENT = 20
// A run that has not ended after this many visits is cut off (a fight nobody can win, say)
const MAX_VISITS = 2000
// Landings sampled per aim to estimate where a dart thrown at it goes
const SAMPLES = 400

const AIMS = ['Bull', '25', ...Array.from({ length: 20 }, (_, i) => [`T${i + 1}`, `D${i + 1}`, `S${i + 1}`]).flat()]

const hitKey = (h: Hit) => `${h.ring}:${h.number}`

// For each aim, the hits a dart thrown at it lands on and their shares; sampled once per spread
const spreadCache = new Map<number, { hits: Hit[]; aims: { label: string; p: number[] }[] }>()
function spreadFor(sigma: number) {
  const cached = spreadCache.get(sigma)
  if (cached) return cached
  const rng = seededRng(Math.round(sigma * 1e6))
  const index = new Map<string, number>()
  const hits: Hit[] = []
  const counts = AIMS.map(label => {
    const c: number[] = []
    for (let i = 0; i < SAMPLES; i++) {
      const hit = hitOf(throwAt(pointFor(label), sigma, rng).segment)
      let k = index.get(hitKey(hit))
      if (k === undefined) index.set(hitKey(hit), (k = hits.push(hit) - 1))
      c[k] = (c[k] ?? 0) + 1
    }
    return { label, c }
  })
  const out = { hits, aims: counts.map(({ label, c }) => ({ label, p: hits.map((_, k) => (c[k] ?? 0) / SAMPLES) })) }
  spreadCache.set(sigma, out)
  return out
}

// What a dart that lands on `hit` does for the party, by the engine: HP off the enemies, Burn put on, HP healed, block (half: it may go unused)
function worth(s: RunState, battle: Battle, hit: Hit): number {
  const r = resolveDart({
    seat: s.turn,
    heroes: s.heroes,
    enemies: battle.enemies,
    items: s.items,
    gold: s.gold,
    content: s.content,
    visit: [...s.visit, hit],
    dealt: s.trace && s.visit.length > 0 ? s.trace.darts.map(d => d.damage) : [],
  })
  const before = battle.enemies
  const hurt = r.enemies.reduce((n, e, i) => n + before[i].hp - e.hp + e.burn - before[i].burn, 0)
  return hurt + r.healed + r.blocked / 2
}

/** Where this dart is best thrown: the aim whose landings are worth most on average. */
function bestAim(s: RunState, battle: Battle, sigma: number): string {
  const { hits, aims } = spreadFor(sigma)
  const values = hits.map(h => worth(s, battle, h))
  let best = aims[0]
  let bestValue = -Infinity
  for (const a of aims) {
    const v = a.p.reduce((n, p, k) => n + p * values[k], 0)
    if (v > bestValue) [best, bestValue] = [a, v]
  }
  return best.label
}

// Memoised per hero, front enemy and its defences, the visit so far (the last number, all on one) and whether healing pays: the aim depends on little else
function aimKey(s: RunState, battle: Battle): string {
  const front = battle.enemies.find(alive)
  const hero = s.heroes[s.turn]
  const d = front ? JSON.stringify(defencesAt(front, s.content.enemies)) : ''
  const hurt = s.heroes.some(h => alive(h) && h.maxHp - h.hp >= 10)
  const others = battle.enemies.filter(alive).length
  return [
    hero.classId,
    hero.artifacts.join(),
    front?.kind,
    front?.chilled,
    front && front.block > 0,
    d,
    s.visit.length,
    s.visit.at(-1)?.number,
    s.visit.every(h => h.number === s.visit[0].number),
    hurt,
    others,
  ].join('|')
}

const PREFERENCE: Record<'fresh' | 'hurt', RoomType[]> = {
  fresh: ['fight', 'treasure', 'event', 'rest', 'shop', 'elite', 'boss'],
  hurt: ['rest', 'treasure', 'event', 'shop', 'fight', 'elite', 'boss'],
}

// The half the party votes for: its preferred room above
function voteAim(s: RunState): string {
  const ways = roomsAbove(s.map, s.floor, s.room)
  const hp = s.heroes.reduce((n, h) => n + h.hp, 0)
  const max = s.heroes.reduce((n, h) => n + h.maxHp, 0)
  const order = PREFERENCE[hp * 2 < max ? 'hurt' : 'fresh']
  const rank = (t: RoomType | undefined) => (t ? order.indexOf(t) : Infinity)
  return rank(ways.left?.type) <= rank(ways.right?.type) ? 'T11' : 'T6'
}

const ringLabel = (r: string, n: number) =>
  r === 'miss' ? 'miss' : r === 'bullseye' ? 'Bull' : r === 'bull' ? '25' : `${r === 'treble' ? 'T' : r === 'double' ? 'D' : 'S'}${n}`

type RunInput = Omit<SimInput, 'runs' | 'seed'>

// A started run with the party's classes picked
function party(input: RunInput, rng: Rng): RunState {
  const cfg: DungeonConfig = { difficulty: input.difficulty, floors: input.floors }
  const classes = input.classes ?? DEFAULT_CLASSES.slice(0, input.party)
  let s: RunState = startRun(cfg, input.party, Math.floor(rng() * 2 ** 32), input.content)
  classes.forEach((c, seat) => (s = pickClass(s, seat, c, c === 'healer' ? HEAL_SEGMENT : null)))
  const begun = beginRun(s)
  const grant = input.grant
  // As beginRun's grant: a hero who owns it already (the Brawler's Iron Knuckles) is not given a second copy
  return grant
    ? {
        ...begun,
        heroes: begun.heroes.map(h => (h.seat === 0 && !h.artifacts.includes(grant) ? { ...h, artifacts: [...h.artifacts, grant] } : h)),
      }
    : begun
}

// Where the bots throw the next dart: memoised, as the best aim depends on little (aimKey)
function aimer(sigma: number): (s: RunState) => string {
  const aims = new Map<string, string>()
  return s => {
    if (s.scene.phase === 'map') return voteAim(s)
    if (s.scene.phase !== 'battle') return 'T20'
    const key = aimKey(s, s.scene.battle)
    const aim = aims.get(key) ?? bestAim(s, s.scene.battle, sigma)
    aims.set(key, aim)
    return aim
  }
}

// One visit of three darts by the hero up, as thrown and after its takeout
function throwVisit(s: RunState, aimOf: (s: RunState) => string, sigma: number, rng: Rng): { thrown: RunState; after: RunState } {
  let thrown = openVisit(s)
  for (let i = 0; i < 3; i++) thrown = throwDart(thrown, hitOf(throwAt(pointFor(aimOf(thrown)), sigma, rng).segment))
  return { thrown, after: endVisit(thrown) }
}

/** What one fight costs a fresh party: its HP lost per hero, whether it fell, and the rounds it took. */
export type FightStats = { hpLost: number; defeat: boolean; rounds: number }

/** The party at full HP fights `encounter` in a `room` on `floor`, and nothing else. */
export function playFight(input: RunInput, room: BattleRoom, encounter: Encounter, floor: number, rng: Rng): FightStats {
  const sigma = sigmaForAverage(input.average)
  const aimOf = aimer(sigma)
  const start = party(input, rng)
  const scale = enemyScale(input.party, floor, input.difficulty)
  const enemies = planIntents(spawnEnemies(encounter, scale, input.content.enemies), 1, rng, input.content.enemies)
  let s: RunState = {
    ...start,
    floor,
    scene: { phase: 'battle', battle: { room, enemies, round: 1, resolved: false, lastEnemyTurn: null } },
  }
  let rounds = 0
  for (let visits = 0; visits < MAX_VISITS && s.scene.phase === 'battle' && s.floor === floor; visits++) {
    rounds = s.scene.battle.round
    s = throwVisit(s, aimOf, sigma, rng).after
  }
  const lost = start.heroes.reduce((n, h) => n + h.hp - s.heroes[h.seat].hp, 0)
  return { hpLost: lost / input.party, defeat: !s.heroes.some(alive), rounds }
}

/** One bot-played run from `seed`; `log` collects it visit by visit. */
export function playRun(input: RunInput, rng: Rng, log: string[] | null = null): RunStats {
  const sigma = sigmaForAverage(input.average)
  let s = party(input, rng)
  const enemyName = (uid: string | null, st: RunState) => {
    const e = st.scene.phase === 'battle' ? st.scene.battle.enemies.find(x => x.uid === uid) : undefined
    return e ? st.content.enemies[e.kind].name : '-'
  }
  const aimOf = aimer(sigma)
  const visitsBySeat: RunStats['visits'] = s.heroes.map(() => ({}))
  let fights = 0
  let rounds = 0
  let damageTaken = 0
  for (let visits = 0; visits < MAX_VISITS && s.scene.phase !== 'ended'; visits++) {
    const scene = s.scene
    if (scene.phase === 'treasure') {
      // The best artifact (the rarest: a shop's price ranks them) the party can pay for (a treasure's and an elite's are free), else nothing
      const offer = scene.offers[s.turn] ?? []
      const roster = s.content.artifacts
      const price = (id: string) => priceOf(id, DUNGEON_RULES, roster)
      const index = offer.reduce(
        (best, a, i) => ((!scene.shop || price(a) <= s.gold) && (best < 0 || price(a) > price(offer[best])) ? i : best),
        -1,
      )
      s = index < 0 ? passTreasure(s, s.turn) : pickTreasure(s, s.turn, index)
    } else if (scene.phase === 'event')
      s = voteEvent(
        s,
        s.turn,
        Math.max(
          0,
          EVENTS[scene.event].decisions.findIndex(d => costOf(d) <= s.gold),
        ),
      )
    else {
      const before = s
      const { thrown, after } = throwVisit(s, aimOf, sigma, rng)
      s = after
      if (before.scene.phase === 'battle') {
        const round = before.scene.battle.round
        const t = thrown.trace
        const front = before.scene.battle.enemies.find(alive)
        if (t && front) {
          const v = (visitsBySeat[t.seat][front.kind] ??= { visits: 0, dealt: 0 })
          v.visits++
          v.dealt += t.enemies.reduce((n, e) => n + e.hpBefore - e.hpAfter, 0)
        }
        if (log && t)
          log.push(
            `F${before.floor} R${round} P${t.seat + 1}: ${t.darts.map(d => `${ringLabel(d.ring, d.number)} ${d.damage}`).join(', ')} = ${t.total} on ${enemyName(t.darts[0]?.target ?? null, before)}`,
          )
        const ended = s.scene.phase !== 'battle' || s.floor !== before.floor
        if (ended) {
          fights++
          rounds += round
        }
        const turn = !ended && s.scene.phase === 'battle' && s.scene.battle.round > round ? s.scene.battle.lastEnemyTurn : null
        // The enemies act inside endVisit, so the HP lost across it is their damage (a defeat's last turn too)
        damageTaken += s.heroes.reduce((n, h) => n + Math.max(0, thrown.heroes[h.seat].hp - h.hp), 0)
        for (const a of turn?.actions ?? []) {
          const hurt = a.hits.reduce((n, h) => n + h.damage, 0)
          log?.push(
            `  ${enemyName(a.uid, s)}: ${a.name}${a.hits.length ? `, ${hurt} damage (${a.hits.reduce((n, h) => n + h.blocked, 0)} blocked)` : ''}`,
          )
        }
      }
    }
  }
  const outcome = s.scene.phase === 'ended' ? s.scene.outcome : null
  log?.push(outcome ? `${outcome === 'victory' ? 'Victory' : 'Defeat'} after ${s.cleared} rooms` : `Cut off after ${MAX_VISITS} visits`)
  return {
    victory: outcome === 'victory',
    floor: s.floor,
    cleared: s.cleared,
    fights,
    rounds,
    damageTaken,
    hpLeft: s.heroes.reduce((n, h) => n + h.hp, 0),
    healed: s.stats.map(st => st.healed),
    visits: visitsBySeat,
  }
}

export function simulate(input: SimInput): SimResult {
  const rng = seededRng(input.seed)
  const log: string[] = []
  const runs = Array.from({ length: input.runs }, (_, i) => playRun(input, rng, i === 0 ? log : null))
  const mean = (f: (r: RunStats) => number) => Math.round((runs.reduce((n, r) => n + f(r), 0) / runs.length) * 10) / 10
  const fights = runs.reduce((n, r) => n + r.fights, 0)
  return {
    runs: runs.length,
    victories: runs.filter(r => r.victory).length,
    cleared: mean(r => r.cleared),
    fights: mean(r => r.fights),
    roundsPerFight: fights === 0 ? 0 : Math.round((runs.reduce((n, r) => n + r.rounds, 0) / fights) * 10) / 10,
    damageTaken: mean(r => r.damageTaken),
    hpLeft: mean(r => r.hpLeft),
    log: log.slice(0, SIM_LIMITS.logLines),
  }
}
