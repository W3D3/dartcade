// The webhook events between two snapshots of one game (spec: Events). Pure; the service keeps the
// previous snapshot. Score events (bust, 180, checkout) read a visit the way the caller and the
// lights do, through shared/visitOutcome.ts.
import type { Dart, MinigolfGame, Snapshot } from '../schema/game-ws.js'
import { isCoop } from '../shared/gameNames.js'
import { sum } from '../shared/math.js'
import { visitOutcome } from '../shared/visitOutcome.js'
import { golfResult, ringOf, type DartData, type WebhookEvent } from '../shared/webhooks/events.js'

/** What every game's view has (EngineGameFields plus the turn and the winner). */
type Common = {
  currentPlayer: number
  winner: number | null
  phase?: string
  currentVisitDarts: Dart[]
  totalVisits: number[]
  legs?: number[]
  /** Teams; `legs` only in a mode played in legs (Soccer's teams count goals instead). */
  teams?: { seats: number[]; legs?: number }[]
}

/** A dart as a short name: T20, D16, S5, SB (25), DB (50), M (a miss). */
export function dartName(d: Dart): string {
  const { number, multiplier } = d.segment
  if (multiplier === 0) return 'M'
  if (number === 50) return 'DB'
  if (number === 25) return 'SB'
  return `${'SDT'[multiplier - 1]}${number}`
}

function dartData(d: Dart, index: number): DartData {
  return {
    dart: index + 1,
    segment: dartName(d),
    number: d.segment.number,
    multiplier: d.segment.multiplier,
    ring: ringOf(d.segment.number, d.segment.multiplier),
    score: d.score,
  }
}

const inBullOff = (g: Common): boolean => g.phase === 'bulloff'

function dartEvents(before: Common, after: Common): WebhookEvent[] {
  const sameVisit = sum(before.totalVisits) === sum(after.totalVisits) && before.currentPlayer === after.currentPlayer
  if (!sameVisit || inBullOff(after) || after.currentVisitDarts.length !== before.currentVisitDarts.length + 1) return []
  const i = after.currentVisitDarts.length - 1
  const data = dartData(after.currentVisitDarts[i], i)
  const seat = after.currentPlayer
  const out: WebhookEvent[] = [{ kind: 'dart.thrown', seat, data }]
  if (data.number === 25 || data.number === 50) out.push({ kind: 'dart.bull', seat, data: { ...data, double: data.number === 50 } })
  return out
}

/** X01: one outcome per visit, when it is over (spec: visit.finished, 180, ton, bust, checkout). */
function x01VisitEvents(
  before: Extract<Snapshot, { gameId: 'x01' }>['game'],
  after: Extract<Snapshot, { gameId: 'x01' }>['game'],
): WebhookEvent[] {
  const o = visitOutcome(before, after)
  if (o === null || o.kind === 'shanghai') return []
  // At the takeout of a short visit the darts are the ones open before it
  const open = after.currentPlayer === before.currentPlayer && after.currentVisitDarts.length > 0 ? after : before
  const darts = open.currentVisitDarts.map(dartName)
  if (o.kind === 'bust')
    return [
      { kind: 'bust', seat: o.seat, data: { score: 0, darts, bust: true } },
      { kind: 'visit.finished', seat: o.seat, data: { score: 0, darts, bust: true } },
    ]
  // A checkout takes the whole score the visit started on
  const visit = { score: o.kind === 'checkout' ? (after.visitStartScores[o.seat] ?? 0) : o.total, darts, bust: false }
  const out: WebhookEvent[] = [{ kind: 'visit.finished', seat: o.seat, data: visit }]
  if (visit.score === 180) out.push({ kind: 'visit.180', seat: o.seat, data: visit })
  if (visit.score >= 100) out.push({ kind: 'visit.ton', seat: o.seat, data: visit })
  if (o.kind === 'checkout') out.push({ kind: 'checkout', seat: o.seat, data: { ...visit, leg: o.leg, match: o.match } })
  return out
}

/** Other modes: a visit is over at its third dart, or at the takeout of a shorter one. */
function plainVisitEvents(before: Common, after: Common): WebhookEvent[] {
  if (inBullOff(before)) return []
  const committed = sum(after.totalVisits) > sum(before.totalVisits)
  const third =
    !committed &&
    before.currentPlayer === after.currentPlayer &&
    before.currentVisitDarts.length < 3 &&
    after.currentVisitDarts.length === 3
  const short = committed && before.currentVisitDarts.length < 3
  if (!third && !short) return []
  const darts = (third ? after : before).currentVisitDarts
  return [
    {
      kind: 'visit.finished',
      seat: before.currentPlayer,
      data: { score: sum(darts.map(d => d.score)), darts: darts.map(dartName), bust: false },
    },
  ]
}

function legEvents(before: Common, after: Common): WebhookEvent[] {
  const leg = after.teams ? sum(after.teams.map(t => t.legs ?? 0)) : sum(after.legs ?? [])
  if (after.teams && before.teams) {
    const won = after.teams.findIndex((t, i) => (t.legs ?? 0) > (before.teams?.[i]?.legs ?? 0))
    if (won < 0) return []
    const seats = after.teams[won].seats
    return [{ kind: 'leg.won', seat: seats.includes(before.currentPlayer) ? before.currentPlayer : seats[0], data: { leg } }]
  }
  const seat = (after.legs ?? []).findIndex((n, i) => n > (before.legs?.[i] ?? 0))
  return seat < 0 ? [] : [{ kind: 'leg.won', seat, data: { leg } }]
}

type Golf = Pick<MinigolfGame, 'holeIdx' | 'balls' | 'lastHole' | 'pars'>

function golfEvents(before: Golf, after: Golf): WebhookEvent[] {
  const hole = (seat: number, idx: number, strokes: number): WebhookEvent => {
    const par = after.pars[idx] ?? 0
    return { kind: 'golf.hole', seat, data: { hole: idx + 1, strokes, par, toPar: strokes - par, result: golfResult(strokes, par) } }
  }
  if (before.holeIdx === after.holeIdx)
    return after.balls.flatMap((b, seat) =>
      b.status === 'holed' && before.balls[seat]?.status !== 'holed' ? [hole(seat, after.holeIdx, b.strokes)] : [],
    )
  // The stroke that ends a hole moves on to the next in the same snapshot: read the finished one's scores
  const lh = after.lastHole
  if (lh === null || lh.index !== before.holeIdx) return []
  return before.balls.flatMap((b, seat) => (b.status === 'holed' ? [] : [hole(seat, lh.index, lh.scores[seat])]))
}

function endEvents(before: Snapshot, after: Snapshot): WebhookEvent[] {
  if (before.status !== 'active' || after.status === 'active') return []
  if (after.status === 'aborted') return [{ kind: 'game.aborted', seat: null, data: {} }]
  const g: Common = after.game
  const seat = g.winner !== null && !isCoop(after.gameId) ? g.winner : null
  const places = (after.results ?? []).map((r, i) => ({ name: after.players[i]?.name ?? '', place: r.placement }))
  return [{ kind: 'game.finished', seat, data: { winner: seat === null ? null : (after.players[seat]?.name ?? null), places } }]
}

/** The events from `before` to `after`; `before` null: the first snapshot of the game seen here. */
export function eventsFor(before: Snapshot | null, after: Snapshot): WebhookEvent[] {
  const g: Common = after.game
  const prev = before?.sessionId === after.sessionId && before.gameId === after.gameId ? before : null
  if (prev === null) {
    // A game rebuilt after a restart is seen with darts on it: it started long ago
    const fresh = after.status === 'active' && sum(g.totalVisits) === 0 && g.currentVisitDarts.length === 0
    return fresh ? [{ kind: 'game.started', seat: null, data: { players: after.players.map(p => p.name) } }] : []
  }
  const p: Common = prev.game
  const out: WebhookEvent[] = [...dartEvents(p, g)]
  if (prev.gameId === 'x01' && after.gameId === 'x01') out.push(...x01VisitEvents(prev.game, after.game))
  else out.push(...plainVisitEvents(p, g))
  out.push(...legEvents(p, g))
  if (prev.gameId === 'minigolf' && after.gameId === 'minigolf') out.push(...golfEvents(prev.game, after.game))
  const leftBullOff = inBullOff(p) && !inBullOff(g)
  if (after.status === 'active' && !inBullOff(g) && (p.currentPlayer !== g.currentPlayer || leftBullOff))
    out.push({ kind: 'turn', seat: g.currentPlayer, data: {} })
  out.push(...endEvents(prev, after))
  return out
}
