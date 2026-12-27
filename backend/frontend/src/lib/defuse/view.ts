// Bomb Defusal's words for the screens: the rules line and the header (Defuse-Solo, Defuse-Coop).
import type { DefuseGame } from '$lib/api/game-ws'
import { specOf, type BombSpec, type Difficulty } from '$shared/defuse'
import { fmtClock } from '../missions/view.js'

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard', custom: 'Custom' }

/** "Solo · Normal · 6 wires · 3:45", "Co-op · 3 players · Hard · 7 wires · 4:30" */
export const bombLine = (difficulty: Difficulty, wires: number, timeS: number, players: number): string =>
  [players > 1 ? `Co-op · ${players} players` : 'Solo', DIFFICULTY_LABEL[difficulty], `${wires} wires`, fmtClock(timeS * 1000)].join(' · ')

/** The rules line from a game's config. */
export const defuseRules = (cfg: { difficulty: Difficulty; custom: BombSpec }, players: number): string => {
  const spec = specOf(cfg)
  return bombLine(cfg.difficulty, spec.wires.length, spec.timeS, players)
}

/** The header line from a running game. */
export const defuseMeta = (g: DefuseGame): string => bombLine(g.cfg.difficulty, g.wires.length, g.cfg.timeS, g.order.length)
