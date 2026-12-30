// What the caller says, decided from the previous and the new snapshot. The server decides the
// game; this only picks words. How a visit ended is read in $shared/visitOutcome (the lights read it too).

import type { DefuseGame, Snapshot, SoccerGame, X01Game } from '$lib/api/game-ws'
import { finishRoute } from '$shared/checkout.js'
import { sum } from '$shared/math.js'
import { targetOf, valueOf } from '$lib/bobs27/view'
import { committed, isOver, legsPlayed, visitEnd, visitOutcome, type VisitOutcome } from '$shared/visitOutcome.js'

export { legsOf } from '$shared/visitOutcome.js'

type VisitGame = Pick<X01Game, 'currentPlayer' | 'phase' | 'bustThisVisit' | 'visitLocked' | 'currentVisitDarts' | 'totalVisits'> &
  Partial<Pick<X01Game, 'legs' | 'firstTo' | 'teams'>>
/** A score counting down to 0 (X01, 121 Checkout): the visit is what it took off, 0 is a checkout. */
type CountdownGame = VisitGame &
  Pick<X01Game, 'scores' | 'visitStartScores'> &
  Partial<Pick<X01Game, 'opened'>> & { config: Pick<X01Game['config'], 'outMode'> & Partial<X01Game['config']> }
/** A visit total counting up (Higher Lower, Shanghai, Bob's 27): no checkout to call. */
type TallyGame = VisitGame & { visitTotal: number; shanghai?: boolean }
/** What the caller reads of a game: X01's own fields; other score-based modes are read into them by callGame. */
export type CallGame = CountdownGame | TallyGame

/** The caller's view of a score-based game (the snapshot's `scoreBased`); null for a mode without a score to call. */
export function callGame(s: Snapshot): CallGame | null {
  switch (s.gameId) {
    case 'x01':
      return s.game
    case 'p121': {
      const g = s.game
      const scores = g.seats.map(x => x.left)
      const visitStartScores = scores.map((left, i) => (i === g.currentPlayer ? g.visitStartLeft : left))
      return { ...g, scores, visitStartScores, bustThisVisit: g.bust, config: { outMode: g.cfg.outMode } }
    }
    case 'catch40': {
      const g = s.game
      const scores = g.seats.map(x => x.left)
      const visitStartScores = scores.map((left, i) => (i === g.currentPlayer ? g.visitStartLeft : left))
      return { ...g, scores, visitStartScores, bustThisVisit: g.bust, config: { outMode: 'double' } }
    }
    case 'hilo':
      // A missed dart ends the visit and costs a life: called like a bust
      return { ...s.game, bustThisVisit: s.game.visitLocked }
    case 'shanghai':
      return {
        ...s.game,
        visitTotal: s.game.visitScore,
        bustThisVisit: false,
        visitLocked: s.game.shanghai !== null,
        shanghai: s.game.shanghai !== null,
      }
    // The round's points (0 is "no score"); a clip voice can't say which double is next
    case 'bobs27': {
      const g = s.game
      return { ...g, visitTotal: g.hits * valueOf(targetOf(g)), bustThisVisit: false, visitLocked: false }
    }
    case 'atc':
    case 'minigolf':
    case 'cricket':
    case 'mission':
    case 'dungeon':
    case 'killer':
    case 'defuse':
    case 'soccer':
      return null
  }
}

/** Dart Soccer: "Game shot" for the winning goal, else "Goal" for a goal or "Ball won" for a bull, said once per dart. */
function soccerCalls(before: SoccerGame, after: SoccerGame): Call {
  if (after.winner !== null) return before.winner === null ? [['gameshot']] : []
  if (after.darts.length <= before.darts.length) return []
  const outcome = after.darts.at(-1)?.outcome
  if (outcome === 'goal') return [['goal']]
  return outcome === 'ball' ? [['ball_won']] : []
}

/**
 * What the caller says for a mode without a running score, between two snapshots of the same game:
 * Killer calls "Killer" when a player becomes one, "Out" when one goes out, then "Game shot" for the
 * last one standing; Dart Soccer calls "Goal" and "Ball won", and "Game shot" for the winning goal. A clip-based voice can't say
 * whose number, so names are left out.
 */
export function eventCalls(before: Snapshot | null, after: Snapshot): Call {
  if (after.gameId === 'defuse' && (before === null || before.gameId === 'defuse')) return defuseCalls(before?.game ?? null, after.game)
  if (after.gameId === 'soccer' && before?.gameId === 'soccer') return soccerCalls(before.game, after.game)
  if (after.gameId !== 'killer' || before?.gameId !== 'killer') return []
  const was = before.game.seats
  const call: Call = after.game.seats.flatMap((s, i): Call => {
    if (s.out && !was[i].out) return [['killer_out']]
    return s.killer && !was[i].killer ? [['killer']] : []
  })
  if (after.game.winner !== null && before.game.winner === null) call.push(['gameshot'])
  return call
}

/** Parts said in order; each part lists choices by preference: a key, or a phrase (keys said one
 *  after another) that plays only when the voice has every one of them. */
export type Call = (string | string[])[][]

export function callsFor(before: CallGame | null, after: CallGame): Call {
  if (before === null) {
    if (after.phase === 'bulloff') return [['bulling_start']]
    const pristine =
      after.phase === 'game' && sum(after.totalVisits) === 0 && after.currentVisitDarts.length === 0 && legsPlayed(after) === 0
    return pristine ? [['gameon']] : []
  }
  if (after.phase === 'bulloff') return before.phase === 'bulloff' ? [] : [['bulling_start']]
  if (before.phase === 'bulloff') return after.phase === 'game' ? [['gameon']] : []
  if (before.phase !== 'game') return []

  if (isOver(before)) {
    // A correction in a visit that is already over: if the visit wasn't committed and is still over
    // for the same player, compare the calls; if they differ, announce the new one.
    if (!committed(before, after) && after.currentPlayer === before.currentPlayer && isOver(after)) {
      const beforeCall = callOf(visitEnd(before))
      const afterCall = callOf(visitEnd(after))
      if (JSON.stringify(beforeCall) !== JSON.stringify(afterCall)) return afterCall
    }
    return []
  }
  const outcome = visitOutcome(before, after)
  return outcome ? callOf(outcome) : []
}

function callOf(o: VisitOutcome): Call {
  switch (o.kind) {
    case 'bust':
      // Prefer a dedicated "busted" clip; a voice without one (e.g. most Autodarts packs) falls back
      // to its own "No score" clip, same as the real Autodarts caller does on a bust.
      return [['busted', '0']]
    case 'shanghai':
      // A pack with a Shanghai clip says it; every other says "Game shot"
      return [['shanghai', 'gameshot']]
    case 'checkout':
      // A game without legs (121 Checkout): the target made, nothing more to say
      if (o.leg === null) return [['gameshot']]
      return o.match ? [['matchshot', 'gameshot']] : [legPart(o.leg)]
    case 'visit':
      return [[String(o.total)]]
  }
}

/** What the next thrower needs and in which leg, when they can finish it. */
export type Checkout = { seat: number; remaining: number; leg: number }

/** At the takeout: what the next thrower needs, when they can finish it in one visit. Null when no
 *  visit was committed (an undo or a correction), at a new leg or the end, and on a fresh page. */
export function checkoutFor(before: CallGame | null, after: CallGame): Checkout | null {
  if (before?.phase !== 'game' || after.phase !== 'game' || !('scores' in after)) return null
  if (!committed(before, after)) return null
  const leg = legsPlayed(after)
  if (leg !== legsPlayed(before)) return null
  const seat = after.currentPlayer
  const remaining = after.teams?.find(t => t.seats.includes(seat))?.score ?? after.scores[seat]
  const handicap = after.config.handicaps?.[seat]
  const rules = {
    inMode: handicap?.inMode ?? after.config.inMode ?? 'straight',
    outMode: handicap?.outMode ?? after.config.outMode,
    opened: after.opened?.[seat] ?? true,
    bullValue: after.config.bullValue,
  }
  return finishRoute(remaining, 3, rules) ? { seat, remaining, leg } : null
}

/** "Game shot, and the nth leg": the voice's own clip, else stitched from the clips it has (a pack without
 *  "and" or the leg number still says what it can). */
export const legPart = (n: number): (string | string[])[] => [
  `gameshot_leg_${n}`,
  ['gameshot', 'and', `leg_${n}`],
  ['gameshot', `leg_${n}`],
  'gameshot',
]

/** "You require N": the whole phrase, else the lead-in and the number. */
export const requirePart = (n: number): (string | string[])[] => [`require_${n}`, ['you_require', String(n)]]

/** Whether to say a checkout call: with `repeat` off, not again for a seat whose score is the one
 *  last announced for it in this leg (after a bust or a no-score visit). Remembers what it lets through. */
export function createCheckoutMemory(): (c: Checkout, repeat: boolean) => boolean {
  let leg = -1
  const said = new Map<number, number>()
  return (c, repeat) => {
    if (c.leg !== leg) {
      said.clear()
      leg = c.leg
    }
    if (!repeat && said.get(c.seat) === c.remaining) return false
    said.set(c.seat, c.remaining)
    return true
  }
}

/** One clip per key of the first choice the voice has, a random variant of each. Missing parts are skipped. */
export function pickClips<T>(
  call: Call,
  clips: Record<string, T[]>,
  pick: (n: number) => number = n => Math.floor(Math.random() * n),
): T[] {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  const has = (k: string) => (clips[k]?.length ?? 0) > 0
  const out: T[] = []
  for (const part of call) {
    const choice = part.find(c => (typeof c === 'string' ? has(c) : c.every(has)))
    if (choice === undefined) continue
    for (const k of typeof choice === 'string' ? [choice] : choice) out.push(clips[k][pick(clips[k].length)])
  }
  return out
}

/**
 * Bomb Defusal: "Defused" or "Boom" at the end, "Wire cut" for each cut before it, a bust like X01's
 * (the pack's "Wrong wire", else "Busted", else "No score"), "No score" when the darts left can no longer
 * cut the wire, and what the live wire requires at the start and at each new visit (a cut ends the visit,
 * so the next wire is named when the next visit starts), when its rule can cut it in the darts left.
 * `before` is null on a fresh page or a new game: only a game not yet started is announced then.
 */
// A bust like X01's (the pack's "Wrong wire", else "Busted", else "No score"); no outshot: "No score"
const END_CALL: Record<'bust' | 'noout', string[]> = { bust: ['wrong_wire', 'busted', '0'], noout: ['0'] }

/** Bomb Defusal's clock warning: the pack's "Thirty seconds", else the number. */
export const defuseClockCall = (seconds: number): Call => [[`seconds_${seconds}`, String(seconds)]]

function defuseCalls(before: DefuseGame | null, after: DefuseGame): Call {
  const require = (): Call => {
    const wire = after.live === null ? null : after.wires[after.live]
    return wire && after.route ? [requirePart(wire.left ?? wire.number)] : []
  }
  if (before === null) {
    const pristine = after.outcome === null && after.startedAt === null && after.visit.length === 0 && sum(after.totalVisits) === 0
    return pristine ? require() : []
  }
  if (after.outcome !== null) return before.outcome === null ? [[after.outcome]] : []
  const cut = (g: DefuseGame) => g.wires.filter(w => w.cut).length
  if (cut(after) > cut(before)) return [['wire_cut']]
  const last = after.visit.at(-1)?.result
  if (last !== before.visit.at(-1)?.result && (last === 'bust' || last === 'noout')) return [END_CALL[last]]
  const newVisit = sum(after.totalVisits) > sum(before.totalVisits) && after.visit.length === 0
  return newVisit ? require() : []
}
