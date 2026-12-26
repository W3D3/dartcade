import type { Snapshot } from '../../schema/game-ws.js'
import type { Trigger } from '../../shared/lights/index.js'
import { cricketTriggers } from './cricket.js'
import { dungeonTriggers } from './dungeon.js'
import { defuseTriggers } from './defuse.js'
import { commonTriggers } from './common.js'
import { hiloTriggers } from './hilo.js'
import { killerTriggers } from './killer.js'
import { minigolfTriggers } from './minigolf.js'
import { missionTriggers, missionWon } from './mission.js'
import { p121Triggers } from './p121.js'
import { x01Triggers } from './x01.js'

/** What the lights react to between two snapshots of one game; `before` null: the game is new here. */
export function triggersFor(before: Snapshot | null, after: Snapshot): Trigger[] {
  const prev = before?.gameId === after.gameId ? before : null
  const common = commonTriggers(prev?.game ?? null, after.game)
  // X01 already emits game.won on the winning dart when the match ends in a checkout (x01Triggers);
  // drop the common one fired later, at takeout, so Matchshot plays once. A round-limit win (no
  // checkout, backend/src/games/x01.ts's roundLimitWinner) never fires it from x01Triggers, so the
  // common one here is the only one and must stay.
  // Dungeon and Bomb Defusal end in an outcome of their own (dungeonTriggers, defuseTriggers): a lost game sets a winner too.
  const checkedOut = after.gameId === 'x01' && after.game.winner !== null && after.game.scores[after.game.winner] === 0
  // A mission ends when every run is over, completed or not: only a completed one is a win
  const lost = after.gameId === 'mission' && !missionWon(after.game)
  const filtered =
    checkedOut || lost || after.gameId === 'dungeon' || after.gameId === 'defuse' ? common.filter(t => t.kind !== 'game.won') : common
  return [...gameTriggers(prev, after), ...filtered]
}

function gameTriggers(before: Snapshot | null, after: Snapshot): Trigger[] {
  switch (after.gameId) {
    case 'x01':
      return x01Triggers(before?.gameId === 'x01' ? before.game : null, after.game)
    case 'hilo':
      return hiloTriggers(before?.gameId === 'hilo' ? before.game : null, after.game)
    case 'minigolf':
      return minigolfTriggers(before?.gameId === 'minigolf' ? before.game : null, after.game)
    case 'cricket':
      return cricketTriggers(before?.gameId === 'cricket' ? before.game : null, after.game)
    case 'p121':
      return p121Triggers(before?.gameId === 'p121' ? before.game : null, after.game)
    case 'dungeon':
      return dungeonTriggers(before?.gameId === 'dungeon' ? before.game : null, after.game)
    case 'killer':
      return killerTriggers(before?.gameId === 'killer' ? before.game : null, after.game)
    case 'mission':
      return missionTriggers(before?.gameId === 'mission' ? before.game : null, after.game)
    case 'defuse':
      return defuseTriggers(before?.gameId === 'defuse' ? before.game : null, after.game)
    case 'atc':
    case 'catch40':
    case 'shanghai':
    case 'bobs27':
    case 'soccer':
      return []
  }
}
