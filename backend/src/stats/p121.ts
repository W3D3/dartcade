// The Stats page's 121 Checkout numbers (Stats-121.dc.html), from the stored details of the user's
// games (games/p121.ts detail()): their own seat's tries, doubles and runs. A game is a session.
import type { HistoryGame } from '../db/history.js'
import type { components } from '../schema/api.js'
import type { P121Detail } from '../session/types.js'
import { plural } from '../shared/plural.js'
import { round1, sum } from '../shared/math.js'

type P121Stats = components['schemas']['P121Stats']
type Insight = components['schemas']['StatsInsight']
type Seat = P121Detail['seats'][number]

export type P121Game = { game: HistoryGame; detail: P121Detail }

const LAST_SESSIONS = 14
const BAND = 5
const MAX_BANDS = 6
const TOP_DOUBLES = 5
/** Fewer tries than this in a band and its rate says too little to compare. */
const ENOUGH_TRIES = 3

const monthOf = (d: Date) => d.toISOString().slice(0, 7)
const monthName = (key: string) => new Date(`${key}-01T00:00:00Z`).toLocaleString('en', { month: 'long', timeZone: 'UTC' })
/** The first target of the band of 5 a target is in: 121–125, 126–130, … */
const bandOf = (target: number) => Math.floor((target - 1) / BAND) * BAND + 1

type Session = { game: HistoryGame; seat: Seat; dartsPerTry: number | null }

function sessionOf({ game, detail }: P121Game): Session | null {
  const seat = game.mySeat === null ? undefined : detail.seats.at(game.mySeat)
  if (!seat || seat.tries.length === 0) return null
  const darts = game.config.dartsPerTry
  return { game, seat, dartsPerTry: typeof darts === 'number' ? darts : null }
}

/** The checkout rate by band of targets, the last band taking every target above it. */
function bandsOf(sessions: Session[]): P121Stats['bands'] {
  const tries = sessions.flatMap(s => s.seat.tries)
  if (tries.length === 0) return []
  const first = bandOf(Math.min(...tries.map(t => t.target)))
  const lastFrom = Math.min(bandOf(Math.max(...tries.map(t => t.target))), first + (MAX_BANDS - 1) * BAND)
  const bands: P121Stats['bands'] = []
  for (let from = first; from <= lastFrom; from += BAND) {
    const top = from === lastFrom
    const inBand = tries.filter(t => t.target >= from && (top || t.target < from + BAND))
    bands.push({ from, to: top ? null : from + BAND - 1, tries: inBand.length, made: inBand.filter(t => t.made).length })
  }
  return bands
}

/** The longest run of made tries over the sessions, each session's own (detail's bestRun). */
function bestRunOf(sessions: Session[]): P121Stats['bestRun'] {
  return sessions.reduce<P121Stats['bestRun']>(
    (b, s) => (s.seat.bestRun && (!b || s.seat.bestRun.length > b.length) ? s.seat.bestRun : b),
    null,
  )
}

function commonInsight(darts: P121Stats['darts']): Insight | null {
  const total = sum(darts.map(d => d.count))
  const sorted = [...darts].sort((a, b) => b.count - a.count)
  const top = sorted.at(0)
  const next = sorted.at(1)
  // Most common means no tie for it
  if (!top || total < ENOUGH_TRIES || (next && next.count === top.count)) return null
  return { lead: String(top.darts), text: `darts is your most common checkout: ${top.count} of your ${plural(total, 'checkout')}.` }
}

const bandName = (b: P121Stats['bands'][number]) => (b.to === null ? `${b.from}+` : `${b.from}–${b.to}`)

/** The first band (of enough tries) whose rate is half the lowest band's or less, both rates named. */
function hardInsight(bands: P121Stats['bands']): Insight | null {
  const known = bands.filter(b => b.tries >= ENOUGH_TRIES)
  const base = known.at(0)
  if (!base || base.made === 0) return null
  const rate = (b: (typeof bands)[number]) => b.made / b.tries
  const hard = known.find(b => rate(b) <= rate(base) / 2)
  if (!hard) return null
  const pct = (b: (typeof bands)[number]) => `${Math.round(rate(b) * 100)}%`
  return {
    lead: bandName(hard),
    text: `is where it gets hard: you check out ${pct(hard)} of these targets, against ${pct(base)} at ${bandName(base)}.`,
  }
}

/** In the month of the latest session: its best highest target against its first session's, the month named (it need not be this one). */
function climbInsight(sessions: Session[]): Insight | null {
  const month = sessions.at(-1) && monthOf(sessions[sessions.length - 1].game.finished_at)
  const inMonth = sessions.filter(s => monthOf(s.game.finished_at) === month)
  const first = inMonth.at(0)?.seat.highestReached
  if (!month || inMonth.length < 2 || first === undefined) return null
  const best = Math.max(...inMonth.map(s => s.seat.highestReached))
  if (best <= first) return null
  return { lead: `+${best - first}`, text: `on your highest target since your first session in ${monthName(month)}.` }
}

/** The 121 page's numbers over these games (newest first). */
export function p121Report(list: P121Game[]): Omit<P121Stats, 'range'> {
  const sessions = [...list].reverse().flatMap(g => sessionOf(g) ?? [])
  const tries = sessions.flatMap(s => s.seat.tries)
  const made = tries.filter(t => t.made)
  const top = sessions.reduce<Session | null>((b, s) => (b === null || s.seat.highestReached > b.seat.highestReached ? s : b), null)
  const counts = new Map<number, number>()
  for (const t of made) counts.set(t.darts, (counts.get(t.darts) ?? 0) + 1)
  const allowed = new Map<number, number>()
  for (const s of sessions) if (s.dartsPerTry !== null) allowed.set(s.dartsPerTry, (allowed.get(s.dartsPerTry) ?? 0) + 1)
  const doubles = new Map<string, number>()
  for (const s of sessions) for (const d of s.seat.doubles) if (d.hits > 0) doubles.set(d.label, (doubles.get(d.label) ?? 0) + d.hits)
  const bands = bandsOf(sessions)
  const darts = [...counts].sort(([a], [b]) => a - b).map(([n, count]) => ({ darts: n, count }))
  return {
    games: list.length,
    tries: tries.length,
    made: made.length,
    highest: top && { target: top.seat.highestReached, gameId: top.game.id, finishedAt: top.game.finished_at.toISOString() },
    dartsPerCheckout: made.length ? round1(sum(made.map(t => t.darts)) / made.length) : null,
    dartsAllowed: [...allowed].sort((a, b) => b[1] - a[1]).at(0)?.[0] ?? null,
    bestRun: bestRunOf(sessions),
    sessions: sessions
      .slice(-LAST_SESSIONS)
      .map(s => ({ highest: s.seat.highestReached, gameId: s.game.id, finishedAt: s.game.finished_at.toISOString() })),
    bands,
    darts,
    doubles: [...doubles]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, TOP_DOUBLES)
      .map(([label, count]) => ({ label, count })),
    insights: [commonInsight(darts), hardInsight(bands), climbInsight(sessions)].filter(i => i !== null),
  }
}
