// The full-screen callouts over the game for its big moments (design: the canvas's Callouts page, FX-*).
// Decided from consecutive snapshots by the same visitOutcome the caller speaks from, so the words on screen
// come with the voice; only the step of the dart that made it plays one: never the first snapshot (a page load),
// another game's, a reconnect or a correction.
import { MAX_VISIT } from '$shared/darts.js'
import { sum } from '$shared/math.js'
import { legsOf, visitOutcome } from '$shared/visitOutcome.js'
import type { DefuseGame, X01Game } from './api/game-ws.js'
import { FINISH_LABEL } from './defuse/view.js'
import { fmtClock } from './missions/view.js'
import type { GameSettings } from './gameSettings.js'
import type { Snapshot } from './ws.js'

export type Callout =
  | {
      kind: 'max'
      name: string
      /** Which of the thrower's 180s this match it is, 1-based. */
      nth: number
      /** The score before the visit and after it. */
      from: number
      to: number
    }
  | {
      kind: 'leg'
      /** The winner: the player, or their team. */
      name: string
      /** The leg just won, 1-based. */
      leg: number
      checkout: number
      /** The checkout's darts, as the board names them. */
      route: string[]
      /** Darts the winner took this leg. */
      darts: number
      /** Legs after this one: "2 – 1" between two sides, the winner's alone in a party. */
      score: string
      won: number
      firstTo: number
    }
  | {
      kind: 'match'
      name: string
      /** The other sides. */
      vs: string[]
      score: string
      stats: { label: string; value: string }[]
    }
  | {
      kind: 'defused'
      /** Co-op: who cut the last wire; null solo. */
      name: string | null
      /** The dart that cut it, as the board names it. */
      dart: string
      wire: number
      timeLeft: string
      wires: string
      darts: number
    }
  | {
      kind: 'boom'
      /** The wire it went off on, 1-based, of how many. */
      wire: number
      of: number
      /** "Double out · 24 of 66 left" */
      line: string
      cut: number
      darts: number
      busts: number
    }

/** How long each callout plays, in ms (its keyframes' duration). */
export const CALLOUT_MS: Record<Callout['kind'], number> = { max: 4600, leg: 4200, match: 6600, defused: 6600, boom: 5200 }

type CalloutKey = 'callout180' | 'calloutLeg' | 'calloutMatch'
/** The setting that turns each callout off: a bomb's end is its match's. */
const SETTING: Record<Callout['kind'], CalloutKey> = {
  max: 'callout180',
  leg: 'calloutLeg',
  match: 'calloutMatch',
  defused: 'calloutMatch',
  boom: 'calloutMatch',
}

/** The callout a step from `prev` to `next` reveals, if any. */
export function calloutFor(prev: Snapshot | null, next: Snapshot): Callout | null {
  if (prev?.sessionId === next.sessionId && prev.gameId === 'defuse' && next.gameId === 'defuse') return defuseCallout(prev.game, next)
  if (prev?.sessionId !== next.sessionId || prev.gameId !== 'x01' || next.gameId !== 'x01') return null
  // Only the step of the dart that made it: not a reconnect that missed darts, nor a resent snapshot
  if (sum(next.game.totalDarts) !== sum(prev.game.totalDarts) + 1) return null
  const o = visitOutcome(prev.game, next.game)
  const g = next.game
  if (o?.kind === 'visit' && o.total === MAX_VISIT) {
    return {
      kind: 'max',
      name: next.players[o.seat]?.name ?? '',
      // The open visit counts at the takeout
      nth: g.count180[o.seat] + 1,
      from: g.visitStartScores[o.seat],
      to: g.scores[o.seat],
    }
  }
  if (o?.kind !== 'checkout' || o.leg === null) return null
  const sides = sidesOf(next)
  const mine = sides.findIndex(s => s.seats.includes(o.seat))
  // Legs count up at the takeout, so the winner's is still the old count
  const legs = sides.map((s, i) => s.legs + (i === mine ? 1 : 0))
  const score = legs.length === 2 ? `${legs[mine]} – ${legs[1 - mine]}` : String(legs[mine])
  const checkout = g.visitStartScores[o.seat]
  const name = sides[mine].name
  if (o.match) {
    const darts = g.dartsThrown[o.seat] + g.currentVisitDarts.length
    const avg = darts > 0 ? ((g.pointsScored[o.seat] + checkout) * 3) / darts : 0
    return {
      kind: 'match',
      name,
      vs: sides.filter((_, i) => i !== mine).map(s => s.name),
      score,
      stats: [
        { label: 'Avg', value: avg.toFixed(1) },
        { label: 'Checkout', value: String(checkout) },
        { label: '180s', value: String(g.count180[o.seat]) },
      ],
    }
  }
  const seats = sides[mine].seats
  return {
    kind: 'leg',
    name,
    leg: o.leg,
    checkout,
    route: g.currentVisitDarts.map(d => d.segment.name),
    darts: g.legVisits.filter(v => seats.includes(v.seat)).reduce((a, v) => a + v.darts, 0) + g.currentVisitDarts.length,
    score,
    won: legs[mine],
    firstTo: g.firstTo,
  }
}

/** The bomb's end, on the step that ended it: the last cut, or the clock (no dart) or a bust that ran it out. */
function defuseCallout(prev: DefuseGame, next: Snapshot & { game: DefuseGame }): Callout | null {
  const g = next.game
  if (prev.outcome !== null || g.outcome === null) return null
  const darts = sum(g.totalDarts) + g.currentVisitDarts.length
  if (g.outcome === 'defused') {
    const last = g.wires.length - 1
    const by = g.wires[last].cutBy
    return {
      kind: 'defused',
      name: g.order.length > 1 && by !== null ? (next.players[by]?.name ?? null) : null,
      dart: g.currentVisitDarts.at(-1)?.segment.name ?? '',
      wire: g.wires.length,
      timeLeft: fmtClock(g.timeLeftMs ?? 0),
      wires: `${g.wires.length}/${g.wires.length}`,
      darts,
    }
  }
  const at = g.boom?.wire ?? g.wires.findIndex(w => !w.cut)
  const wire = g.wires.at(at)
  return {
    kind: 'boom',
    wire: at + 1,
    of: g.wires.length,
    line: wire ? `${FINISH_LABEL[wire.finish]} · ${g.boom?.left ?? wire.number} of ${wire.number} left` : '',
    cut: g.wires.filter(w => w.cut).length,
    darts,
    busts: g.busts,
  }
}

/** Who plays against whom: the teams, else each seat on its own. */
function sidesOf(s: Snapshot & { game: X01Game }): { name: string; seats: number[]; legs: number }[] {
  const g = s.game
  if (g.teams) return g.teams.map(t => ({ name: t.name, seats: [...t.seats], legs: t.legs }))
  return s.players.map((p, seat) => ({ name: p.name, seats: [seat], legs: legsOf(g, seat) }))
}

export const calloutOn = (c: Callout, settings: Pick<GameSettings, CalloutKey>): boolean => settings[SETTING[c.kind]]
