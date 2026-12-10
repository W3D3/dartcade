// Whole games played through a module's reducer by bots (and scripted humans), the way the bot
// scheduler drives them: botTarget aims, throwAt lands the dart, a takeout ends the visit.
import type { BoardEvent, GameModule, Player } from '../session/types.js'
import type { Segment } from '../shared/board.js'
import { throwAt } from '../bots/accuracy.js'
import { sigmaForLevel } from '../bots/levels.js'
import { manualDart } from '../session/manualDart.js'
import { seededRng, type Rng } from '../session/rng.js'
import { DARTS_PER_VISIT } from '../shared/darts.js'

/** A bot of a level, or a human who throws the same dart every time. */
export type SimSeat = { level: number } | { human: Segment }

type View = { winner: number | null; visitLocked?: boolean; phase?: string }
export type BotModule<S = unknown> = GameModule<S, object, View>

const OPENED: BoardEvent = { kind: 'visit.opened', data: {} }
const TAKEOUT: BoardEvent = { kind: 'takeout.finished', data: {} }
const dartEvent = (segment: Segment, index: number): BoardEvent => ({
  kind: 'dart.detected',
  data: { visit_id: 'sim', index, dart: manualDart(segment), source_seq: 0 },
})

const over = (v: View) => v.winner !== null || v.phase === 'finished'

/** Plays a game to its end; throws if it isn't over after `maxVisits` (a stuck bot). */
export function playBotGame<S>(module: BotModule<S>, config: object, seats: SimSeat[], rng: Rng, maxVisits = 2000) {
  const players: Player[] = seats.map((_, i) => ({ name: `P${i}` }))
  let s = module.init(config, players, rng)
  let visits = 0
  // A game that keeps time (Missions) reads the time of every input, as the engine gives it
  let now = 0
  const input = (apply: (st: S) => S) => {
    now += 2000
    s = apply(module.onClock ? module.onClock(s, now, s) : s)
  }
  while (!over(module.view(s, players))) {
    if (visits++ >= maxVisits) throw new Error(`${module.id}: no result after ${maxVisits} visits`)
    input(st => module.onBoardEvent(st, OPENED).state)
    const up = module.getCurrentPlayer(s)
    const seat = seats[up]
    let takeout = true
    for (let d = 0; d < DARTS_PER_VISIT; d++) {
      const v = module.view(s, players)
      if (v.visitLocked === true || over(v)) break
      let segment: Segment
      if ('human' in seat) segment = seat.human
      else {
        const target = module.botTarget?.(s, up, d)
        if (!target || target === 'takeout') break
        // An action in place of a dart (a mission bot gives up) ends the turn itself, like the engine's
        if ('type' in target) {
          input(st => module.onUserAction(st, target).state)
          takeout = false
          break
        }
        segment = throwAt(target, sigmaForLevel(seat.level), rng).segment
      }
      const dart = dartEvent(segment, d)
      input(st => module.onBoardEvent(st, dart).state)
    }
    if (takeout) input(st => module.onBoardEvent(st, TAKEOUT).state)
  }
  return { state: s, view: module.view(s, players), visits }
}

/** How often seat 0 (level `a`) beats seat 1 (level `b`) over `games` two-player games, starting
 *  seat alternating by swapping the levels every other game. Seeded, so always the same. */
export function winRate<S>(module: BotModule<S>, config: object, a: number, b: number, games: number, seed = 1): number {
  const rng = seededRng(seed)
  let wins = 0
  for (let g = 0; g < games; g++) {
    const swap = g % 2 === 1
    const { view } = playBotGame(module, config, swap ? [{ level: b }, { level: a }] : [{ level: a }, { level: b }], rng)
    if (view.winner === (swap ? 1 : 0)) wins++
  }
  return wins / games
}
