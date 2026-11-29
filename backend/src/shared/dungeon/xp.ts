// The XP a Dungeon run pays each hero (shared/progression.ts DUNGEON_XP): pure, so the server pays it
// at the end of the run and the end screen and summary show the same number.
import { DUNGEON_XP, dungeonDayFactor } from '../progression.js'
import type { RoomType } from './content/rooms.js'
import type { Difficulty } from './rules.js'

export type XpRun = {
  outcome: 'victory' | 'defeat' | null
  difficulty: Difficulty
  /** Rooms the party finished: the boss's too on a win. */
  cleared: number
  /** The rooms taken, from floor 1. */
  path: readonly { type: RoomType }[]
  /** A DEV shortcut resolved a room. */
  dev: boolean
}

/** What the run pays each hero: nothing until it is won or lost, nor once a DEV shortcut played a part. */
export function xpFor(run: XpRun): number {
  if (run.outcome === null || run.dev) return 0
  const won = run.outcome === 'victory'
  const beaten = run.path.slice(0, run.cleared)
  const rooms = beaten.filter(r => r.type !== 'boss').length
  const elites = beaten.filter(r => r.type === 'elite').length
  const raw = rooms * DUNGEON_XP.room + elites * DUNGEON_XP.elite + (won ? DUNGEON_XP.boss : 0)
  return roundTo5(raw * DUNGEON_XP.difficulty[run.difficulty] * (won ? 1 : DUNGEON_XP.defeat))
}

/** What a hero is paid of the run's `xp`, given the Dungeon runs they were paid today. */
export const dungeonPayout = (xp: number, paidToday: number): number => roundTo5(xp * dungeonDayFactor(paidToday))

const roundTo5 = (n: number) => Math.round(n / 5) * 5
