// The party and enemies the animation lab plays on: a Dungeon fight built from content ids the way the
// server's view has it, plus a real trace from the shared engine's resolveVisit.
import type { DungeonEnemy, DungeonGame, DungeonTrace } from '$lib/api/game-ws'
import { defencesAt, ENEMIES, type EnemyId } from '$shared/dungeon/content/enemies'
import { CLASSES, type ClassId } from '$shared/dungeon/content/classes'
import { intentView, planIntents } from '$shared/dungeon/enemyTurn'
import { DUNGEON_RULES } from '$shared/dungeon/rules'
import { seededRng } from '$shared/rng'
import { CODE_ENEMIES, DEFAULT_CONTENT } from '$shared/dungeon/content/overrides.js'
import { resolveVisit } from '$shared/dungeon/resolve'
import type { Enemy, Hero } from '$shared/dungeon/state'
import { onNumber } from '../playground/script'

export type Cast = { heroes: ClassId[]; enemies: EnemyId[] }
export const DEFAULT_CAST: Cast = { heroes: ['brawler', 'archer'], enemies: ['slime', 'skeleton'] }
export const MAX_CAST = 4
export const NAMES = ['Lena', 'Max', 'Ines', 'Tom']

const heroOf = (seat: number, classId: ClassId): Hero => ({
  seat,
  classId,
  healSegment: classId === 'healer' ? 20 : null,
  hp: 70,
  maxHp: 80,
  block: 0,
  artifacts: [CLASSES[classId].startingArtifact],
})
const enemyOf = (i: number, kind: EnemyId): Omit<Enemy, 'intent'> => ({
  uid: `e${i}`,
  kind,
  hp: ENEMIES[kind].hp,
  maxHp: ENEMIES[kind].hp,
  power: 1,
  burn: 0,
  chilled: false,
  block: 0,
})

export const heroesOf = (cast: Cast): Hero[] => cast.heroes.map((c, i) => heroOf(i, c))
export const enemiesOf = (cast: Cast): Enemy[] =>
  planIntents(
    cast.enemies.map((k, i) => enemyOf(i, k)),
    1,
    seededRng(1),
  )

export function viewOf(e: Enemy): DungeonEnemy {
  const d = defencesAt(e.kind, e.hp, e.maxHp)
  return {
    ...e,
    name: CODE_ENEMIES[e.kind].name,
    sprite: e.kind,
    intent: intentView(e, DUNGEON_RULES),
    weak: d.weak,
    resist: d.resist,
    immune: d.immune,
  }
}

/** A fight over `cast` with the enemies' state (hp, burn, chilled) as given: the game and its battle. */
export function fight(cast: Cast, enemies: Enemy[] = enemiesOf(cast), room: 'fight' | 'boss' = 'fight') {
  const battle = {
    room,
    round: 1,
    target: enemies.find(e => e.hp > 0)?.uid ?? null,
    enemies: enemies.map(e => viewOf(e)),
    lastEnemyTurn: null,
  }
  return { battle, game: sampleGame(cast, { battle }) }
}

/** A game over `cast`, `over` any game field. */
export function sampleGame(cast: Cast, over: Partial<DungeonGame> = {}): DungeonGame {
  const heroes = heroesOf(cast)
  return {
    phase: 'battle',
    difficulty: 'medium',
    floors: 9,
    floor: 2,
    room: 0,
    path: [0],
    cleared: 1,
    map: { lanes: 1, floors: [] },
    votes: heroes.map(() => null),
    voteDarts: heroes.map(() => null),
    order: heroes.map(h => h.seat),
    currentPlayer: 0,
    nextPlayer: heroes.length > 1 ? 1 : null,
    winner: null,
    outcome: null,
    visitLocked: false,
    gold: 12,
    heroes,
    items: [],
    itemNames: {},
    battle: null,
    trace: null,
    offers: null,
    shop: false,
    taken: null,
    placing: null,
    event: null,
    lastEvent: null,
    lastHeal: null,
    lastReward: null,
    summary: null,
    currentVisitDarts: [],
    totalDarts: heroes.map(() => 0),
    totalVisits: heroes.map(() => 0),
    ...over,
  }
}

/** The engine's own trace for three darts from hero 0 on the cast's enemies (hits are `number × ring`: 1 single, 2 double, 3 treble, 0 miss). */
export function sampleTrace(cast: Cast, darts: readonly (readonly [number, 0 | 1 | 2 | 3])[], hp?: number): DungeonTrace {
  const enemies = enemiesOf(cast).map(e => (hp ? { ...e, hp, maxHp: hp } : e))
  const visit = darts.map(([n, m]) => (m === 0 ? { number: 0, ring: 'miss' as const, score: 0 } : onNumber(n, m)))
  return resolveVisit({ seat: 0, visit, heroes: heroesOf(cast), enemies, items: [], gold: 0, content: DEFAULT_CONTENT }).trace
}
