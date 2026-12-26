// Pure view helpers for Bob's 27: the header and rules lines, the round's target and what a round did,
// each seat's line on the match screen, and when a miss would put a player out. Fed by the Bobs27Game snapshot.
import type { Bobs27Game } from '../api/game-ws'
import { plural, ordinal } from '../fmt.js'
import { DARTS_PER_VISIT } from '$shared/darts'
import { START_SCORE, isHit, missWouldEnd, targetLabel, valueOf } from '$shared/bobs27'

export { isHit, targetLabel, valueOf }

type Visit = Bobs27Game['seats'][number]['visits'][number]
type Rounds = Pick<Bobs27Game, 'round' | 'targets'>

/** The number whose double this round aims at (25: the bull). */
export const targetOf = (g: Rounds): number => g.targets[g.round - 1]

/** A double on the strips and charts: its number, B for the bull. */
export const shortLabel = (target: number): string => (target === 25 ? 'B' : String(target))

const zeroRule = (c: { belowZero: 'out' | 'continue' }) => (c.belowZero === 'out' ? 'out at 0 or below' : 'keep going below 0')

/** The rules as one line, for the lobby, history and the result: "D1 to Bull · out at 0 or below". */
export const bobs27Rules = (c: { bull: boolean; belowZero: 'out' | 'continue' }): string =>
  `D1 to ${c.bull ? 'Bull' : 'D20'} · ${zeroRule(c)}`

/** The match header: "Practice · 1 player · out at 0 or below", "4 players · out at 0 or below · Round 12". */
export const bobs27Meta = (g: Bobs27Game, players: number): string =>
  players === 1 ? `Practice · 1 player · ${zeroRule(g.cfg)}` : `${plural(players, 'player')} · ${zeroRule(g.cfg)} · Round ${g.round}`

/** What a round did to the score: "+14", "−14", "0". */
export const deltaText = (delta: number): string => (delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : '0')

/** A score, with a real minus: "−17". */
export const scoreText = (score: number): string => (score < 0 ? `−${-score}` : String(score))

/** A seat's score after each round it played, in order. */
export const scoresAfter = (visits: readonly Pick<Visit, 'delta'>[]): number[] => {
  let score = START_SCORE
  return visits.map(v => (score += v.delta))
}

/** The seat's round of the double being played, once thrown. */
export const visitThisRound = (g: Bobs27Game, seat: number): Visit | undefined => g.seats[seat].visits.find(v => v.round === g.round)

const throwing = (g: Bobs27Game, seat: number) => g.phase === 'game' && seat === g.currentPlayer

/** Hits and darts so far, the open visit's included. */
export function doublesOf(g: Bobs27Game, seat: number): { hits: number; darts: number } {
  const done = g.seats[seat].visits.reduce((n, v) => ({ hits: n.hits + v.hits, darts: n.darts + v.darts }), { hits: 0, darts: 0 })
  return throwing(g, seat) ? { hits: done.hits + g.hits, darts: done.darts + g.currentVisitDarts.length } : done
}

/** "31%". */
export const percent = (hits: number, darts: number): string => `${darts === 0 ? 0 : Math.round((hits * 100) / darts)}%`

/** The most the seat can still finish on: every dart left a hit. */
export function maxFromHere(g: Bobs27Game, seat: number): number {
  const left = g.targets.slice(g.round - 1).map((t, i) => {
    const darts =
      i > 0
        ? DARTS_PER_VISIT
        : throwing(g, seat)
          ? DARTS_PER_VISIT - g.currentVisitDarts.length
          : visitThisRound(g, seat)
            ? 0
            : DARTS_PER_VISIT
    return darts * valueOf(t)
  })
  return g.seats[seat].score + left.reduce((a, b) => a + b, 0)
}

/** A round without a hit on this double would put the seat out: it has yet to hit it this round. */
export const mustHit = (g: Bobs27Game, seat: number): boolean =>
  g.phase === 'game' &&
  g.cfg.belowZero === 'out' &&
  g.seats[seat].out === null &&
  !visitThisRound(g, seat) &&
  !(throwing(g, seat) && g.hits > 0) &&
  missWouldEnd(g.seats[seat].score, targetOf(g))

/** The three darts of the seat's round on this double: lit for a hit, dim for a miss, open until thrown. */
export type Pip = 'hit' | 'miss' | 'open'

export function roundPips(g: Bobs27Game, seat: number): Pip[] {
  const target = targetOf(g)
  const v = visitThisRound(g, seat)
  return Array.from({ length: DARTS_PER_VISIT }, (_, i) => {
    if (throwing(g, seat)) {
      const d = g.currentVisitDarts.at(i)
      return d === undefined ? 'open' : isHit(d, target) ? 'hit' : 'miss'
    }
    return v ? visitPips(v)[i] : 'open'
  })
}

/** A finished round's three darts: its hits lit, then its misses (the order isn't kept). */
export const visitPips = (v: Pick<Visit, 'hits' | 'darts'>): Pip[] =>
  Array.from({ length: DARTS_PER_VISIT }, (_, i) => (i < v.hits ? 'hit' : i < v.darts ? 'miss' : 'open'))

/** "1 hit", "no hit". */
const hitsText = (hits: number) => (hits === 0 ? 'no hit' : plural(hits, 'hit'))

/** A finished round as a line: "1 hit on D12", "no hit on D11". */
export const roundText = (v: Pick<Visit, 'hits' | 'round'>, targets: readonly number[]): string =>
  `${hitsText(v.hits)} on ${targetLabel(targets[v.round - 1])}`

/** Where an out seat ranks while the game goes on: behind everyone still in or out later. */
export function outPlace(g: Bobs27Game, seat: number): number {
  const s = g.seats[seat]
  if (s.place !== null || s.out === null) return s.place ?? 1
  const out = s.out
  return 1 + g.seats.filter((o, i) => i !== seat && (o.out === null || o.out > out || (o.out === out && o.score > s.score))).length
}

export type Stat = { label: string; value: string; sub: string; tone: 'accent' | 'danger' | 'loss' | 'plain' }

/** What the seat's round did, or the one before: "This visit +24 · 1 hit · was 87", "Last visit −22 · no hit on D11". */
export function visitStat(g: Bobs27Game, seat: number): Stat | null {
  if (throwing(g, seat) && g.currentVisitDarts.length > 0) {
    const gained = g.hits * valueOf(targetOf(g))
    return {
      label: 'This visit',
      value: `+${gained}`,
      sub: `${hitsText(g.hits)} · was ${scoreText(g.seats[seat].score - gained)}`,
      tone: 'accent',
    }
  }
  const now = visitThisRound(g, seat)
  const v = now ?? g.seats[seat].visits.at(-1)
  if (!v) return null
  return {
    label: now ? 'This visit' : 'Last visit',
    value: deltaText(v.delta),
    sub: roundText(v, g.targets),
    tone: v.delta < 0 ? 'loss' : 'plain',
  }
}

/** Doubles hit so far, or, when a miss would put the seat out, what that miss would do. */
export function riskStat(g: Bobs27Game, seat: number, name: string): Stat {
  const score = g.seats[seat].score
  const target = targetOf(g)
  if (mustHit(g, seat)) {
    return {
      label: `No hit on ${targetLabel(target)}`,
      value: `${scoreText(score)} → ${scoreText(score - valueOf(target))}`,
      sub: `out · one hit keeps ${name} in`,
      tone: 'danger',
    }
  }
  const d = doublesOf(g, seat)
  return { label: 'Doubles hit', value: `${d.hits} / ${d.darts}`, sub: percent(d.hits, d.darts), tone: 'plain' }
}

/** The phone row's line: "1 hit on D12 · +24", "Must hit · no hit → −17, out", "Out at D6", "Up next". */
export function seatLine(g: Bobs27Game, seat: number): string {
  const s = g.seats[seat]
  if (s.out !== null) return `Out at ${targetLabel(g.targets[s.out - 1])}`
  if (mustHit(g, seat)) return `Must hit · no hit → ${scoreText(s.score - valueOf(targetOf(g)))}, out`
  const v = visitThisRound(g, seat)
  if (v) return `${roundText(v, g.targets)} · ${deltaText(v.delta)}`
  return seat === g.nextPlayer ? 'Up next' : ''
}

/** An out seat's line: "Out at D6 · score went to −3 · 4th". */
export const outLine = (g: Bobs27Game, seat: number): string =>
  `Out at ${targetLabel(g.targets[(g.seats[seat].out ?? 1) - 1])} · score went to ${scoreText(g.seats[seat].score)} · ${ordinal(outPlace(g, seat))}`
