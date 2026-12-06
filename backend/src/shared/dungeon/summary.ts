// The run summary (Dungeon-Pixel-Summary): the end screen and the details page read the same one.
import type { MapRoom } from './map.js'
import type { BestVisit, RunState, SeatStats } from './run.js'
import type { Hero } from './state.js'
import { xpFor } from './xp.js'

export type RunSummary = {
  outcome: 'victory' | 'defeat' | null
  difficulty: RunState['cfg']['difficulty']
  floors: number
  cleared: number
  gold: number
  /** What fights gave: segment items dropped, artifacts taken from elites. */
  earned: RunState['earned']
  /** The rooms taken, from floor 1. */
  path: MapRoom[]
  heroes: (Pick<Hero, 'seat' | 'classId' | 'hp' | 'maxHp' | 'artifacts'> & SeatStats)[]
  best: BestVisit | null
  /** What the run pays each hero (xpFor): 0 until it ends. */
  xp: number
}

export function runSummary(s: RunState): RunSummary {
  const outcome = s.scene.phase === 'ended' ? s.scene.outcome : null
  const path = s.path.flatMap((lane, i) => s.map.floors[i]?.filter(r => r.lane === lane) ?? [])
  return {
    outcome,
    difficulty: s.cfg.difficulty,
    floors: s.cfg.floors,
    cleared: s.cleared,
    gold: s.gold,
    earned: s.earned,
    path,
    heroes: s.heroes.map(h => ({ seat: h.seat, classId: h.classId, hp: h.hp, maxHp: h.maxHp, artifacts: h.artifacts, ...s.stats[h.seat] })),
    best: s.best,
    xp: xpFor({ outcome, difficulty: s.cfg.difficulty, cleared: s.cleared, path, dev: s.dev }),
  }
}

/** The hero who dealt the most damage; null when nobody dealt any. */
export const mvpOf = (summary: { heroes: readonly { seat: number; damage: number }[] }): number | null => {
  const top = Math.max(0, ...summary.heroes.map(h => h.damage))
  return top > 0 ? (summary.heroes.find(h => h.damage === top)?.seat ?? null) : null
}
