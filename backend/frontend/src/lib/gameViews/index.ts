// Per-game header text. Panels, rows and slots are picked by game id in GameDisplay.
import type { Snapshot } from '../api/game-ws'
import { GAME_NAMES, isGameId } from '$shared/gameNames'
import { p121Meta } from '../p121/view.js'
import { catch40Meta } from '../catch40/view.js'
import { hiloMeta } from '../hilo/view.js'
import { cricketMeta } from '../cricket/view.js'
import { shanghaiMeta } from '../shanghai/view.js'
import { killerMeta } from '../killer/view.js'
import { bobs27Meta } from '../bobs27/view.js'
import { defuseMeta } from '../defuse/view.js'
import { soccerMeta } from '../soccer/view.js'
import { x01Meta, atcMeta, minigolfMeta } from './meta.js'
import { rulesOf } from './rules.js'

export interface GameView {
  title: string
  /** For tight labels, e.g. "ATC matches". */
  shortTitle: string
  meta: (snapshot: Snapshot) => string
}

/** The header's line next to the title. */
function meta(s: Snapshot): string {
  switch (s.gameId) {
    case 'x01':
      return x01Meta(s.game, s.players.length)
    case 'atc':
      return atcMeta(s.game, s.players.length)
    case 'minigolf':
      return minigolfMeta(s.game)
    case 'p121':
      return p121Meta(s.game, s.game.currentPlayer)
    case 'catch40':
      return catch40Meta(s.game, s.game.currentPlayer)
    case 'hilo':
      return hiloMeta(s.game, s.players.length)
    case 'cricket':
      return cricketMeta(s.game, s.players.length)
    case 'mission':
      // "Tungsten Gauntlet · 3 steps · any order" (Mission-Play's header)
      return rulesOf('mission', { mission: s.game.mission }, s.players.length)
    case 'shanghai':
      return shanghaiMeta(s.game, s.players.length)
    case 'killer':
      return killerMeta(s.game, s.players.length)
    case 'bobs27':
      return bobs27Meta(s.game, s.players.length)
    case 'defuse':
      return defuseMeta(s.game)
    case 'soccer':
      return soccerMeta(s.game)
    // "Act 1 · Floor 4 of 9" (Dungeon-Pixel-Map's header)
    case 'dungeon':
      return `Act 1 · Floor ${Math.max(1, s.game.floor)} of ${s.game.floors}`
    default: {
      // A new game id fails to compile here until it has a line; one from a newer server gets none
      const _unknown: never = s
      return ''
    }
  }
}

export function getGameView(gameId: string): GameView {
  const names = isGameId(gameId) ? GAME_NAMES[gameId] : null
  return {
    title: names?.title ?? 'Game',
    shortTitle: names?.short ?? 'Game',
    meta,
  }
}
