import type { DungeonGame } from '../../schema/game-ws.js'
import type { Trigger } from '../../shared/lights/index.js'

type V = Pick<DungeonGame, 'outcome' | 'trace' | 'battle'>

/**
 * A dart landing (each resolves as it lands): a kill if it brought an enemy to 0, else a hit if an
 * enemy lost HP; an undone dart gives back HP and plays nothing. When the enemies act (the round goes
 * up), each hero their turn damaged is hurt. The run's end is Victory or Defeat, never the shared
 * game.won (a lost run has a `winner` too, see triggersFor).
 */
export function dungeonTriggers(before: V | null, after: V): Trigger[] {
  if (after.outcome !== null)
    return before?.outcome === null ? [{ kind: after.outcome === 'victory' ? 'dungeon.victory' : 'dungeon.defeat' }] : []
  if (before === null) return []
  const out: Trigger[] = []
  // Burn in the enemies' turn is not a dart
  const was = new Map(after.battle?.round === before.battle?.round ? before.battle?.enemies.map(e => [e.uid, e.hp]) : [])
  const struck = (after.battle?.enemies ?? []).filter(e => e.hp < (was.get(e.uid) ?? 0))
  if (after.trace && struck.length)
    out.push({ kind: struck.some(e => e.hp === 0) ? 'dungeon.kill' : 'dungeon.hit', seat: after.trace.seat })
  const turn = after.battle?.lastEnemyTurn
  // By the round, not the log: a one-attack enemy logs the same turn every round
  if (turn && after.battle?.round !== before.battle?.round) {
    const hurt = new Set(turn.actions.flatMap(a => a.hits.filter(h => h.damage > 0).map(h => h.seat)))
    for (const seat of [...hurt].sort((a, b) => a - b)) out.push({ kind: 'dungeon.hurt', seat })
  }
  return out
}
