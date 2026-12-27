import type { DefuseGame } from '../../schema/game-ws.js'
import type { Trigger } from '../../shared/lights/index.js'

type V = Pick<DefuseGame, 'wires' | 'visit' | 'outcome' | 'currentPlayer'>

/** A wire cut (green), the wrong wire (red), then defused or boom; the shared game.won is dropped. */
export function defuseTriggers(before: V | null, after: V): Trigger[] {
  if (before === null) return []
  if (after.outcome !== null)
    return before.outcome === null ? [{ kind: after.outcome === 'defused' ? 'defuse.defused' : 'defuse.boom' }] : []
  const cut = (g: V) => g.wires.filter(w => w.cut).length
  if (cut(after) > cut(before)) return [{ kind: 'defuse.cut', seat: after.currentPlayer }]
  const bust = (g: V) => g.visit.at(-1)?.result === 'bust'
  return bust(after) && !bust(before) ? [{ kind: 'defuse.bust', seat: after.currentPlayer }] : []
}
