// Dungeon: a co-op roguelike (docs/superpowers/specs/2026-11-27-dungeon-design.md). The rules and the
// content live in shared/dungeon; this module maps the engine's darts and actions onto the run and
// the run onto the view. The run's generator is seeded from `init`'s rng, so a replay is the same run.
import { describeArtifact } from '../shared/dungeon/content/artifactRules.js'
import { defencesAt } from '../shared/dungeon/content/enemies.js'
import { intentView } from '../shared/dungeon/enemyTurn.js'
import { hitOf } from '../shared/dungeon/hit.js'
import {
  DEFAULT_CONFIG,
  DIFFICULTIES,
  DIFFICULTY_LABEL,
  DUNGEON_RULES,
  FLOOR_COUNTS,
  rulesOf,
  type DungeonConfig,
} from '../shared/dungeon/rules.js'
import {
  beginRun,
  devResolveRoom,
  endVisit,
  openVisit,
  pickClass,
  passTreasure,
  pickTreasure,
  startRun,
  throwDart,
  voteEvent,
  type RunState,
} from '../shared/dungeon/run.js'
import { runSummary } from '../shared/dungeon/summary.js'
import { alive } from '../shared/dungeon/state.js'
import { seededRng } from '../shared/rng.js'
import type { ConfigFieldMeta, DungeonDetail, GameModule, MatchStats, Player, SeatResult, SummaryContext } from '../session/types.js'
import type { DungeonView } from '../session/views.js'
import { validateOptions } from './configMeta.js'
import { dungeonContent } from './dungeonContent.js'
import { row, values } from './matchStats.js'

export type { DungeonConfig }

export const configMeta: Record<Exclude<keyof DungeonConfig, 'grant'>, ConfigFieldMeta> = {
  difficulty: {
    label: 'Difficulty',
    tooltip: 'Enemy HP and damage: Easy for a first run, Medium for about 25 to 45 a visit, Hard and Expert for strong throwers.',
    options: DIFFICULTIES.map(d => ({ value: d, label: DIFFICULTY_LABEL[d] })),
  },
  floors: {
    label: 'Floors',
    tooltip: 'How long the act is; the last floor is the boss.',
    options: FLOOR_COUNTS.map(n => ({ value: n, label: String(n) })),
  },
}

const MATCH_STATS_ROWS = [
  row('damage', 'Damage dealt', 'integer', 'higher'),
  row('bestVisit', 'Best visit', 'integer', 'higher', { compact: true }),
  row('healed', 'Healed', 'integer', 'higher', { compact: true }),
  row('blocked', 'Blocked', 'integer', 'higher', { compact: true }),
  row('hp', 'HP left', 'integer', 'higher'),
]

const over = (s: RunState) => s.scene.phase === 'ended'
const outcomeOf = (s: RunState) => (s.scene.phase === 'ended' ? s.scene.outcome : null)

// No more darts count: the vote is cast, the visit resolved, or the scene takes none
function locked(s: RunState): boolean {
  switch (s.scene.phase) {
    case 'map':
      return s.scene.votes[s.turn] !== null
    case 'battle':
      return s.scene.battle.resolved
    case 'rest':
      return false
    // Darts count until one placed the item; then the visit waits for the takeout
    case 'place':
      return s.scene.placed !== null
    default:
      return true
  }
}

// Every artifact the view names, as the run's content has it: the SPA reads names, text and art from here
function artifactsOf(s: RunState): DungeonView['artifacts'] {
  const scene = s.scene
  const ids = new Set([
    ...s.heroes.flatMap(h => h.artifacts),
    ...(scene.phase === 'treasure' ? scene.offers.flatMap(o => o ?? []) : []),
    ...(s.lastEvent?.artifacts.map(a => a.artifact) ?? []),
  ])
  return Object.fromEntries(
    [...ids].flatMap(id => {
      if (!Object.hasOwn(s.content.artifacts, id)) return []
      const def = s.content.artifacts[id]
      const { name, rarity, trigger, art, sprite } = def
      return [[id, { name, rarity, trigger, description: def.text ?? describeArtifact(def), sprite, ...(art !== undefined && { art }) }]]
    }),
  )
}

export const dungeonModule: GameModule<RunState, DungeonConfig, DungeonView, 'dungeon', DungeonDetail> = {
  id: 'dungeon',
  version: 2,
  defaultConfig: DEFAULT_CONFIG,
  configMeta,

  validate(cfg: DungeonConfig, players: Player[]): string | null {
    const { minParty, maxParty } = rulesOf(cfg)
    if (players.length < minParty || players.length > maxParty) return `A party is ${minParty} to ${maxParty} heroes`
    return validateOptions(cfg, configMeta)
  },

  // The current content, not a copy kept with the game: an admin's edit (a prototyping tool) changes how a
  // stored run replays after a restart, and one that no longer replays is aborted by the engine's rebuild
  init: (cfg, players, rng = seededRng(1)) => startRun(cfg, players.length, Math.floor(rng() * 2 ** 32), dungeonContent()),

  getCurrentPlayer: s => s.turn,

  onBoardEvent(s, e) {
    if (over(s)) return { state: s }
    switch (e.kind) {
      case 'visit.opened':
        return { state: openVisit(s) }
      case 'dart.detected':
        return { state: throwDart(s, hitOf(e.data.dart.segment, e.data.dart.coords)) }
      // A Reset ends the visit like a takeout
      case 'takeout.finished':
      case 'visit.cleared':
        return { state: endVisit(s) }
      default:
        return { state: s }
    }
  },

  onUserAction(s, a) {
    if (over(s)) return { state: s }
    switch (a.type) {
      case 'dungeon_pick_class':
        return { state: pickClass(s, a.seat, a.classId, a.healSegment ?? null) }
      case 'dungeon_choose_reward':
        return { state: pickTreasure(s, a.seat, a.index) }
      case 'dungeon_pass_reward':
        return { state: passTreasure(s, a.seat) }
      case 'dungeon_vote':
        return { state: voteEvent(s, a.seat, a.decision) }
      case 'dungeon_start':
        return { state: beginRun(s) }
      case 'dungeon_dev_resolve':
        return { state: devResolveRoom(s) }
      default:
        return { state: s }
    }
  },

  view(s: RunState): DungeonView {
    const scene = s.scene
    const battle = scene.phase === 'battle' ? scene.battle : null
    const next = over(s) ? s : endVisit(s)
    return {
      phase: scene.phase,
      difficulty: s.cfg.difficulty,
      floors: s.cfg.floors,
      floor: s.floor,
      room: s.room,
      cleared: s.cleared,
      map: s.map,
      path: s.path,
      votes: scene.phase === 'map' ? scene.votes : s.heroes.map(() => null),
      voteDarts: (scene.phase === 'map' ? scene.darts : s.heroes.map(() => null)).map(at => at && { ...at, dist: Math.hypot(at.x, at.y) }),
      order: s.order,
      currentPlayer: s.turn,
      nextPlayer: over(next) ? null : next.turn,
      winner: over(s) ? 0 : null,
      outcome: outcomeOf(s),
      visitLocked: locked(s),
      gold: s.gold,
      heroes: s.heroes,
      items: s.items,
      itemNames: Object.fromEntries(Object.entries(s.content.items).map(([id, d]) => [id, d.name])),
      artifacts: artifactsOf(s),
      battle: battle && {
        room: battle.room,
        round: battle.round,
        target: battle.enemies.find(alive)?.uid ?? null,
        enemies: battle.enemies.map(e => {
          // A boss phase carries its threshold (`below`): only its spots go to the view
          const { weak, resist, immune } = defencesAt(e, s.content.enemies)
          const def = s.content.enemies[e.kind]
          // The screen shows an attack's number, not the scale behind it
          const { power: _, ...shown } = e
          return {
            ...shown,
            name: def.name,
            sprite: def.sprite,
            intent: intentView(e, DUNGEON_RULES, s.content.enemies),
            clock: e.clock ?? null,
            weak,
            resist,
            immune,
          }
        }),
        lastEnemyTurn: battle.lastEnemyTurn,
      },
      trace: s.trace,
      offers: scene.phase === 'treasure' ? scene.offers : null,
      shop: scene.phase === 'treasure' && scene.shop,
      elite: scene.phase === 'treasure' && scene.elite,
      taken: scene.phase === 'treasure' ? scene.taken : null,
      placing: scene.phase === 'place' ? { item: scene.item, placed: scene.placed, fight: scene.fight } : null,
      event: scene.phase === 'event' ? { id: scene.event, votes: scene.votes } : null,
      lastEvent: s.lastEvent,
      lastHeal: s.lastHeal,
      lastReward: s.lastReward,
      summary: over(s) ? runSummary(s) : null,
    }
  },

  // Co-op: the party wins or loses together, so every seat shares first place; `xp` is what the run
  // pays each hero (dungeon/service.ts pays it)
  summarize(s: RunState, ctx: SummaryContext): SeatResult[] {
    const xp = runSummary(s).xp
    return s.heroes.map(h => ({
      placement: 1,
      stats: {
        victory: outcomeOf(s) === 'victory' ? 1 : 0,
        cleared: s.cleared,
        damage: s.stats[h.seat].damage,
        bestVisit: s.stats[h.seat].bestVisit,
        dartsThrown: ctx.totalDarts[h.seat] ?? 0,
        xp,
      },
    }))
  },

  detail: (visits, s): DungeonDetail => ({
    mode: 'dungeon',
    summary: runSummary(s),
    darts: s.heroes.map(h => visits.filter(v => v.seat === h.seat).reduce((n, v) => n + v.darts.length, 0)),
  }),

  matchStats: (_visits, s): MatchStats => ({
    rows: MATCH_STATS_ROWS,
    seats: s.heroes.map(h => {
      const st = s.stats[h.seat]
      return {
        index: h.seat,
        values: values({ damage: st.damage, bestVisit: st.bestVisit, healed: st.healed, blocked: st.blocked, hp: h.hp }),
      }
    }),
  }),
}
