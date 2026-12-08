// Killer's words and marks for every screen (Killer-Draw, Killer-Party, Killer-Phone, Killer-Result),
// from the view alone: the match screen, the big screen and the result read them the same way.
import type { KillerDart, KillerEffect, KillerGame } from '../api'
import { ringLabel, type KillerRing } from '$shared/killer'
import { ordinal, plural } from '../fmt.js'

type Game = Pick<KillerGame, 'config' | 'seats' | 'currentPlayer' | 'phase' | 'visits' | 'round'>
type Seat = KillerGame['seats'][number]

export const RING_NAME: Record<KillerRing, string> = { double: 'doubles', treble: 'trebles', segment: 'whole segment' }
const RING_ONE: Record<KillerRing, string> = { double: 'double', treble: 'treble', segment: 'segment' }

/** "3 lives · doubles" */
export const killerRules = (c: { lives: number; ring: KillerRing }): string => `${plural(c.lives, 'life', 'lives')} · ${RING_NAME[c.ring]}`

/** The match header: "5 players · 3 lives · doubles · Round 6", or "· drawing numbers" before the game. */
export function killerMeta(g: Pick<KillerGame, 'config' | 'phase' | 'round'>, players: number): string {
  const when = g.phase === 'draw' ? 'drawing numbers' : `Round ${g.round}`
  return `${players} players · ${killerRules(g.config)} · ${when}`
}

/** A dart as the board names it: D14, T7, S3, Bull, Miss. */
export function dartName(d: { number: number; multiplier: number }): string {
  if (d.multiplier === 0) return 'Miss'
  if (d.number === 25 || d.number === 50) return d.number === 50 ? 'Bull' : '25'
  return `${d.multiplier === 3 ? 'T' : d.multiplier === 2 ? 'D' : 'S'}${d.number}`
}

/** A seat's ring: "D14" (or "T14", "14"). */
export const ringOf = (g: Game, seat: number): string => ringLabel(g.seats[seat].number ?? 0, g.config.ring)

/** The seats a killer can take lives from: everyone else still in. */
export const targetsOf = (g: Game, seat: number): number[] => g.seats.flatMap((s, i) => (i !== seat && !s.out ? [i] : []))

export type RingMark = { number: number; tone: 'target' | 'own' | 'out' | 'taken' }

/**
 * The numbers marked on the board for the thrower: in the draw every taken number; in the game the
 * rings they can hit (their own while arming, everyone else's still in once a killer), their own as a
 * killer when it costs or heals, and the numbers of players who are out.
 */
export function boardMarks(g: Game): RingMark[] {
  if (g.phase === 'draw') return g.seats.flatMap(s => (s.number === null ? [] : [{ number: s.number, tone: 'taken' as const }]))
  const me = g.seats[g.currentPlayer]
  return g.seats.flatMap((s, i): RingMark[] => {
    if (s.number === null) return []
    if (s.out) return [{ number: s.number, tone: 'out' }]
    if (i === g.currentPlayer) {
      if (!me.killer) return [{ number: s.number, tone: 'target' }]
      return g.config.ownHit === 'nothing' ? [] : [{ number: s.number, tone: g.config.ownHit === 'heal' ? 'target' : 'own' }]
    }
    return me.killer && g.phase === 'game' ? [{ number: s.number, tone: 'target' }] : []
  })
}

/** "Needs D11" while arming; with more than one hit to go, "Needs D11 · 1 of 2". */
export function needsLine(g: Game, seat: number): string {
  const s = g.seats[seat]
  const progress = g.config.hitsToKiller > 1 ? ` · ${s.armed} of ${g.config.hitsToKiller}` : ''
  return `Needs ${ringOf(g, seat)}${progress}`
}

/** "D14 · D11 · D20": what the thrower can hit. */
export const canHitLine = (g: Game, seat: number): string =>
  g.seats[seat].killer
    ? targetsOf(g, seat)
        .map(i => ringOf(g, i))
        .join(' · ')
    : ringOf(g, seat)

/** What a dart did, short, for its slot: "Christoph −1", "Anna out", "Killer!", "+1 hit", "+1 life", "No effect". */
export function effectText(e: KillerEffect, names: readonly string[]): string {
  switch (e.kind) {
    case 'none':
      return 'No effect'
    case 'arm':
      return e.killer ? 'Killer!' : `+${plural(e.hits, 'hit')}`
    case 'hit':
      return e.out ? `${names[e.seat]} out` : `${names[e.seat]} −${e.lives}`
    case 'heal':
      return e.lives > 0 ? `+${plural(e.lives, 'life', 'lives')}` : 'Full lives'
  }
}

/** Lives the open visit took from other seats. */
export const visitTaken = (darts: readonly KillerDart[], thrower: number): number =>
  darts.reduce((n, d) => (d.effect.kind === 'hit' && d.effect.seat !== thrower ? n + d.effect.lives : n), 0)

/** The dart worth throwing next: your own ring while arming; else the weakest player's, and what it would do. */
export function suggestion(g: Game, names: readonly string[]): { label: string; foot: string } | null {
  if (g.phase !== 'game') return null
  const seat = g.currentPlayer
  if (!g.seats[seat].killer) return { label: ringOf(g, seat), foot: 'to become a killer' }
  const targets = targetsOf(g, seat)
  if (targets.length === 0) return null
  const weakest = targets.reduce((a, b) => (g.seats[b].lives < g.seats[a].lives ? b : a))
  return { label: ringOf(g, weakest), foot: g.seats[weakest].lives === 1 ? `takes ${names[weakest]} out` : `${names[weakest]} −1` }
}

/** The visit, by anyone, that last touched this seat: its own, or one that took or healed its lives. */
function lastTouching(g: Game, seat: number) {
  return g.visits.findLast(v => v.seat === seat || v.darts.some(d => d.effect.kind === 'hit' && d.effect.seat === seat))
}

/** "Last visit" under a card (Killer-Party): what last happened to the seat, in one line. */
export function lastVisitLine(g: Game, seat: number, names: readonly string[]): string | null {
  const s = g.seats[seat]
  if (s.out) return `Out in round ${s.outBy?.round ?? g.round}${s.place ? ` · ${ordinal(s.place)}` : ''}`
  const v = lastTouching(g, seat)
  if (!v) return null
  if (v.seat !== seat) {
    const hits = v.darts.filter(d => d.effect.kind === 'hit' && d.effect.seat === seat)
    const lost = hits.reduce((n, d) => n + (d.effect.kind === 'hit' ? d.effect.lives : 0), 0)
    return `${names[v.seat]} hit ${dartName(hits[0])} · −${plural(lost, 'life', 'lives')}`
  }
  const own = (e: KillerEffect) => e.kind === 'hit' && e.seat === seat
  const out = v.darts.find(d => d.effect.kind === 'hit' && d.effect.out && d.effect.seat !== seat)
  if (out && out.effect.kind === 'hit') return `Hit ${dartName(out)} · took ${names[out.effect.seat]}’s last life`
  const taken = visitTaken(v.darts, seat)
  if (taken > 0) {
    const rings = v.darts.filter(d => d.effect.kind === 'hit' && d.effect.seat !== seat).map(dartName)
    return `Hit ${[...new Set(rings)].join(', ')} · ${plural(taken, 'life', 'lives')} taken`
  }
  const made = v.darts.find(d => d.effect.kind === 'arm' && d.effect.killer)
  if (made) return `Hit ${dartName(made)} · now a killer`
  const self = v.darts.find(d => own(d.effect))
  if (self) return `Hit own ${dartName(self)} · −1 life`
  const healed = v.darts.reduce((n, d) => n + (d.effect.kind === 'heal' ? d.effect.lives : 0), 0)
  if (healed > 0) return `Healed ${plural(healed, 'life', 'lives')}`
  if (!s.killer) return `Missed ${ringOf(g, seat)} · ${plural(g.visits.filter(x => x.seat === seat).length, 'visit')} arming`
  return 'No lives taken'
}

/** The phone's line under a name (Killer-Phone). */
export function phoneLine(g: Game, seat: number, upNext: boolean): string {
  const s = g.seats[seat]
  if (s.out) return `Out${s.place ? ` · ${ordinal(s.place)}` : ''}`
  const lostNow = g.visits.at(-1)?.darts.some(d => d.effect.kind === 'hit' && d.effect.seat === seat)
  const state = s.killer ? (lostNow ? '−1 just now' : 'Killer') : `Needs ${ringOf(g, seat)} to become a killer`
  return upNext ? `Up next · ${state}` : state
}

/** The seat that went out in the open visit's last dart or the visit just committed, for the pulsing heart. */
export function justLost(g: Game, darts: readonly KillerDart[], seat: number): boolean {
  const recent = darts.length > 0 ? darts : (g.visits.at(-1)?.darts ?? [])
  return recent.some(d => d.effect.kind === 'hit' && d.effect.seat === seat)
}

// --- Draw (Killer-Draw) ---

/** "Hit S7 first try" / "Hit S7 after 3 tries" for a seat with a number; null without one. */
export function drawnLine(g: Pick<KillerGame, 'draws' | 'config'>, seat: number): string | null {
  const mine = g.draws.filter(d => d.seat === seat)
  const got = mine.find(d => d.result === 'got')
  if (!got) return g.config.numbers === 'random' || mine.length === 0 ? null : 'Dealt'
  return `Hit ${dartName(got)} ${mine.length === 1 ? 'first try' : `after ${mine.length} tries`}`
}

/** The thrower's last draw dart: "Hit 14 · taken · throw again", "Missed · throw again"; null before one. */
export function drawResult(g: Pick<KillerGame, 'draws' | 'currentPlayer'>): { number: string; result: 'got' | 'taken' | 'miss' } | null {
  const last = g.draws.at(-1)
  if (!last || last.seat !== g.currentPlayer) return null
  return { number: last.result === 'miss' ? 'Miss' : String(last.number), result: last.result }
}

/** Seats still without a number: Start says how many to go. */
export const toDraw = (g: Pick<KillerGame, 'seats'>): number => g.seats.filter(s => s.number === null).length

/** The rules as the draw screen's "This game" table (and the details page). */
export function rulesTable(c: KillerGame['config']): [string, string][] {
  const own = { lose: '−1 life', nothing: 'Nothing', heal: '+1 life' }[c.ownHit]
  return [
    ['Lives', String(c.lives)],
    ['Kill ring', RING_NAME[c.ring].replace(/^./, x => x.toUpperCase())],
    ['Become a killer', `${plural(c.hitsToKiller, 'hit')} on your own ${RING_ONE[c.ring]}`],
    [`Own ${RING_ONE[c.ring]} as a killer`, own],
    ['Numbers', c.numbers === 'throw' ? 'Other-hand throw' : 'Random'],
  ]
}

/** The draw screen's "How it works", in the game's own rules. */
export function howItWorks(c: KillerGame['config']): { title: string; text: string }[] {
  const ring = RING_ONE[c.ring]
  const own = { lose: 'Your own costs you one.', nothing: 'Your own does nothing.', heal: 'Your own heals one.' }[c.ownHit]
  return [
    {
      title: 'Get a number.',
      text:
        c.numbers === 'throw'
          ? 'Throw one dart with your other hand. The number you hit is yours. A taken number or a miss: throw again.'
          : 'Every player is dealt a number of their own.',
    },
    { title: 'Become a killer.', text: `Hit the ${ring} of your own number ${c.hitsToKiller === 1 ? 'once' : `${c.hitsToKiller} times`}.` },
    {
      title: 'Take lives.',
      text: `As a killer, every dart in another player’s ${ring} takes one of their ${plural(c.lives, 'life', 'lives')}. ${own}`,
    },
    { title: 'Survive.', text: 'Lose all lives and you’re out. Last player standing wins.' },
  ]
}

// --- Result: the win screen's rows, the details page ---

type PlaceSeat = Pick<Seat, 'out' | 'lives' | 'place' | 'killerDarts' | 'outBy'>

/** One placing: "Out in round 9 · Anna hit D14", "Out in round 8 · never became a killer", "Winner · 1 life left". */
export function placingLine(g: { seats: readonly PlaceSeat[] }, seat: number, names: readonly string[], forfeited = false): string {
  const s = g.seats[seat]
  if (forfeited) return 'Forfeited'
  if (!s.out) return s.place === 1 ? `Winner · ${plural(s.lives, 'life', 'lives')} left` : plural(s.lives, 'life', 'lives') + ' left'
  const round = s.outBy ? `Out in round ${s.outBy.round}` : 'Out'
  if (s.killerDarts === null) return `${round} · never became a killer`
  if (!s.outBy) return round
  return s.outBy.seat === seat ? `${round} · own ${dartName(s.outBy)}` : `${round} · ${names[s.outBy.seat]} hit ${dartName(s.outBy)}`
}

/** The winner's line under the hero: "1 life left · took Lena’s last life with D7 in round 11". */
export function winnerLine(g: Pick<KillerGame, 'seats' | 'winner'>, names: readonly string[]): string {
  if (g.winner === null) return ''
  const w = g.seats[g.winner]
  const last = g.seats
    .flatMap((s, i) => (s.outBy?.seat === g.winner && i !== g.winner ? [{ i, by: s.outBy }] : []))
    .sort((a, b) => b.by.round - a.by.round)
    .at(0)
  const left = `${plural(w.lives, 'life', 'lives')} left`
  return last ? `${left} · took ${names[last.i]}’s last life with ${dartName(last.by)} in round ${last.by.round}` : left
}
