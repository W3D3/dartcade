// What just happened at the board, read from two consecutive snapshots of the same game: a dart
// landed (and how), a visit went bust, or the turn moved on. The match screen's sounds (the tones
// and the thrower's sound pack) play from it.
import type { Dart, Snapshot } from '$lib/api/game-ws'
import { hitsTarget } from './shanghai/view.js'
import { isHit, targetOf } from './bobs27/view.js'

export type DartSound = 'hit' | 'double' | 'treble' | 'miss' | 'bust'
/** `number` is the segment of a treble, which decides whether it gets the treble sound. */
export type DartEvent = { kind: DartSound | 'switch' | 'cut' | 'boom' | 'goal' | 'ball' | 'whistle'; seat: number; number?: number }
/** What the events read of a game: the seat up, the open visit's darts, the seat whose visit just
 *  went bust (null for none), and which darts hit (left out: a dart that scores is a hit). */
export type EventGame = {
  currentPlayer: number
  currentVisitDarts: Dart[]
  bust?: number | null
  currentVisitHits?: boolean[]
  /** Bomb Defusal: wires cut so far; one more is the event, whatever else the dart did. */
  cuts?: number
  /** Bomb Defusal: the bomb went off. */
  boom?: boolean
  /** Dart Soccer: what each dart of the open visit did (a goal, a won ball, ...). */
  outcomes?: readonly string[]
  /** Dart Soccer: the game has a winner (the final whistle). */
  won?: boolean
}

/** How each game mode reads as dart events; a mode added to the snapshot must say how it sounds here. */
function eventGame(s: Snapshot): EventGame {
  switch (s.gameId) {
    case 'x01':
      return { ...s.game, bust: s.game.bustThisVisit ? s.game.currentPlayer : null }
    case 'atc':
    case 'dungeon':
      return s.game
    case 'p121':
      return { ...s.game, bust: s.game.bust ? s.game.currentPlayer : null }
    case 'catch40':
      return { ...s.game, bust: s.game.bust ? s.game.currentPlayer : null }
    case 'hilo': {
      // A lost life is the bust; the turn has already moved on, so it sounds for the seat that lost it
      const r = s.game.lastResult
      return { ...s.game, bust: r && (r.outcome === 'between' || r.outcome === 'miss') ? r.seat : null }
    }
    // A dart scores only on the round's number
    case 'shanghai':
      return { ...s.game, currentVisitHits: s.game.currentVisitDarts.map(d => hitsTarget(d, s.game.target)) }
    // A hit is a dart on the round's double
    case 'bobs27':
      return { ...s.game, currentVisitHits: s.game.currentVisitDarts.map(d => isHit(d, targetOf(s.game))) }
    // A hit is a dart that won the ball or scored
    case 'soccer':
      return {
        ...s.game,
        currentVisitHits: s.game.darts.map(d => d.outcome === 'ball' || d.outcome === 'goal'),
        outcomes: s.game.darts.map(d => d.outcome),
        won: s.game.winner !== null,
      }
    // A hit is a dart that did something: a step towards killer, a life taken or healed
    case 'killer':
      return { ...s.game, currentVisitHits: s.game.darts.map(d => d.effect.kind !== 'none') }
    case 'minigolf':
      // Every dart is a putt
      return { ...s.game, currentVisitHits: s.game.currentVisitDarts.map(() => true) }
    case 'cricket': {
      // A hit is a dart that opened a number or scored on it; one on a number every team has
      // closed is dead and sounds like a miss (so does a dart after the leg is won: no effect is kept)
      const { currentVisitDarts, currentVisitEffects } = s.game
      const hit = (i: number) => (currentVisitEffects[i]?.marks ?? 0) + (currentVisitEffects[i]?.points ?? 0) > 0
      return { ...s.game, currentVisitHits: currentVisitDarts.map((_, i) => hit(i)) }
    }
    // A dart that took something off the wire is a hit; the wrong wire is the bust
    case 'defuse': {
      const { visit, currentPlayer } = s.game
      return {
        ...s.game,
        bust: visit.at(-1)?.result === 'bust' ? currentPlayer : null,
        currentVisitHits: visit.map(d => d.points > 0),
        cuts: s.game.wires.filter(w => w.cut).length,
        boom: s.game.outcome === 'boom',
      }
    }
    case 'mission': {
      // A hit is a dart that moved its step on (the open visit's chips, in dart order)
      const { chips, currentVisitDarts } = s.game
      return { ...s.game, currentVisitHits: currentVisitDarts.map((_, i) => (chips[i]?.gain ?? 0) > 0) }
    }
  }
}

/** The event between two snapshots of the same game mode; null across modes. */
export function snapshotEvent(before: Snapshot, after: Snapshot): DartEvent | null {
  if (before.gameId !== after.gameId) return null
  return dartEvent(eventGame(before), eventGame(after))
}

/** Which sound a dart plays under the switches: a treble of a number not above `trebleAbove` (or
 *  with the treble sound off) plays the hit; null when its switch is off. */
export function dartSound(
  kind: DartSound,
  on: { soundHit: boolean; soundTreble: boolean; trebleAbove: number; soundMiss: boolean; soundBust: boolean },
  number = 0,
): DartSound | null {
  if (kind === 'bust') return on.soundBust ? 'bust' : null
  if (kind === 'miss') return on.soundMiss ? 'miss' : null
  if (kind === 'treble' && on.soundTreble && number > on.trebleAbove) return 'treble'
  return on.soundHit ? (kind === 'treble' ? 'hit' : kind) : null
}

/** The event between `before` and `after`; null when nothing a sound marks happened (a correction, a takeout). */
export function dartEvent(before: EventGame, after: EventGame): DartEvent | null {
  const seat = after.currentPlayer
  if (after.bust != null && before.bust == null) return { kind: 'bust', seat: after.bust }
  if (after.boom && !before.boom) return { kind: 'boom', seat }
  if (after.cuts !== undefined && after.cuts > (before.cuts ?? 0)) return { kind: 'cut', seat }
  const now = after.currentVisitDarts
  if (now.length > before.currentVisitDarts.length) {
    const i = now.length - 1
    const dart = now[i]
    // Around the Clock: a hit is the target, whatever the bed; otherwise anything that scores
    if (after.won && !before.won) return { kind: 'whistle', seat }
    const outcome = after.outcomes?.at(i)
    if (outcome === 'goal' || outcome === 'ball') return { kind: outcome, seat }
    const hit = after.currentVisitHits ? after.currentVisitHits.at(i) === true : dart.score > 0
    if (!hit) return { kind: 'miss', seat }
    if (dart.segment.multiplier === 3) return { kind: 'treble', seat, number: dart.segment.number }
    return { kind: dart.segment.multiplier === 2 ? 'double' : 'hit', seat }
  }
  if (after.currentPlayer !== before.currentPlayer) return { kind: 'switch', seat }
  return null
}
