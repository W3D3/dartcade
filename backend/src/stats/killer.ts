// The Stats page's Killer numbers (Stats-Killer.dc.html), from the stored details of the user's
// games (games/killer.ts detail()): their own seat's lives taken and lost, their number and how they
// armed it, and how each game ended for them. Whose lives they took is by the other seats' names.
import type { HistoryGame } from '../db/history.js'
import type { components } from '../schema/api.js'
import type { KillerDetail } from '../session/types.js'
import { round1, sum } from '../shared/math.js'

type KillerStats = components['schemas']['KillerStats']
type Insight = components['schemas']['StatsInsight']

export type KillerGame = { game: HistoryGame; detail: KillerDetail }

const LAST_GAMES = 8
const TOP_NUMBERS = 6
const TOP_VICTIMS = 4
/** Fewer darts than this at a number and its hit rate says too little to call it the best. */
const ENOUGH_DARTS = 10

const RING_PREFIX: Record<KillerDetail['ring'], string> = { double: 'D', treble: 'T', segment: '' }
const RING_WORD: Record<KillerDetail['ring'], string> = { double: 'double', treble: 'treble', segment: 'number' }

/** One game as the page reads it. */
type Played = {
  game: HistoryGame
  detail: KillerDetail
  me: number
  seat: KillerDetail['seats'][number]
  /** Darts thrown while arming (until the dart that made the user a killer) and how many armed. */
  arming: number
  armed: number
}

function playedOf({ game, detail }: KillerGame): Played | null {
  const me = game.mySeat
  const seat = me === null ? undefined : detail.seats.at(me)
  if (me === null || !seat) return null
  let arming = 0
  let armed = 0
  let killer = false
  for (const v of detail.visits) {
    if (v.seat !== me) continue
    for (const d of v.darts) {
      if (killer) break
      arming++
      if (d.effect.kind === 'arm') armed++
      if (d.effect.killer) killer = true
    }
  }
  return { game, detail, me, seat, arming, armed }
}

const nameOf = (p: Played, seat: number) => p.game.seats.find(s => s.seat === seat)?.name ?? `Seat ${seat + 1}`

/** The ring hit rate per number the user drew, the most drawn first. */
function numbersOf(played: Played[]): KillerStats['numbers'] {
  const by = new Map<string, { label: string; darts: number; hits: number; games: number }>()
  for (const p of played) {
    if (p.seat.number === null || p.arming === 0) continue
    const label = `${RING_PREFIX[p.detail.ring]}${p.seat.number}`
    const n = by.get(label) ?? { label, darts: 0, hits: 0, games: 0 }
    by.set(label, { label, darts: n.darts + p.arming, hits: n.hits + p.armed, games: n.games + 1 })
  }
  return [...by.values()].sort((a, b) => b.games - a.games || b.darts - a.darts)
}

/** Lives the user took from each opponent by name, and what that opponent took back. */
function victimsOf(played: Played[]): KillerStats['victims'] {
  const by = new Map<string, { name: string; taken: number; lost: number }>()
  for (const p of played) {
    p.detail.seats.forEach((other, i) => {
      if (i === p.me) return
      const name = nameOf(p, i)
      const v = by.get(name) ?? { name, taken: 0, lost: 0 }
      by.set(name, { name, taken: v.taken + (p.seat.taken.at(i) ?? 0), lost: v.lost + (other.taken.at(p.me) ?? 0) })
    })
  }
  return [...by.values()]
    .filter(v => v.taken + v.lost > 0)
    .sort((a, b) => b.taken - a.taken || b.lost - a.lost || a.name.localeCompare(b.name))
    .slice(0, TOP_VICTIMS)
}

/** How each game ended for the user: won, second, third, out first (last of three or more), or between. */
function endsOf(played: Played[]): KillerStats['ends'] {
  const ends = { won: 0, second: 0, third: 0, outFirst: 0, other: 0 }
  for (const p of played) {
    const { place } = p.seat
    const seats = p.detail.seats.length
    if (place === 1) ends.won++
    else if (place === seats && seats >= 3) ends.outFirst++
    else if (place === 2) ends.second++
    else if (place === 3) ends.third++
    else ends.other++
  }
  return ends
}

/** Over every number drawn with enough darts: the one whose ring the user hit most often while arming, when it beats the rest. */
function bestNumberInsight(numbers: KillerStats['numbers']): Insight | null {
  const rate = (n: KillerStats['numbers'][number]) => n.hits / n.darts
  const sorted = numbers.filter(n => n.darts >= ENOUGH_DARTS).sort((a, b) => rate(b) - rate(a))
  const best = sorted.at(0)
  const next = sorted.at(1)
  if (!best || !next || rate(best) === rate(next)) return null
  const ring = best.label.startsWith('D') ? 'double' : best.label.startsWith('T') ? 'treble' : 'number'
  const number = best.label.replace(/^[DT]/, '')
  return {
    lead: best.label,
    text: `is your best ${ring}: ${Math.round(rate(best) * 100)}% of your darts hit it while you armed. Hope for ${number} when the numbers are dealt.`,
  }
}

function fastestInsight(played: Played[]): Insight | null {
  const fastest = Math.min(...played.flatMap(p => (p.seat.killerDarts === null ? [] : [p.seat.killerDarts])))
  return Number.isFinite(fastest) ? { lead: String(fastest), text: `${fastest === 1 ? 'dart' : 'darts'}: your fastest killer.` } : null
}

/** Lives lost to the user's own ring (only a killer's own hit takes one, a dart up to three), and the games the user's own dart ended. */
function ownInsight(played: Played[]): Insight | null {
  const own = sum(played.map(p => p.seat.taken.at(p.me) ?? 0))
  if (own === 0) return null
  const fatal = played.filter(p => p.seat.outBy?.seat === p.me).length
  const ring = RING_WORD[played[0].detail.ring]
  const cost = fatal === 0 ? '' : ` Your own dart ended ${fatal === 1 ? 'one game' : `${fatal} games`}.`
  return { lead: String(own), text: `${own === 1 ? 'life' : 'lives'} lost to your own ${ring} as a killer.${cost}` }
}

/** The Killer page's numbers over these games (newest first). */
export function killerReport(list: KillerGame[]): Omit<KillerStats, 'range'> {
  const played = [...list].reverse().flatMap(g => playedOf(g) ?? [])
  const contested = played.filter(p => p.detail.seats.length >= 2)
  const killers = played.flatMap(p => (p.seat.killerDarts === null ? [] : [{ darts: p.seat.killerDarts, p }]))
  const numbers = numbersOf(played)
  const ring = played.at(-1)?.detail.ring ?? 'double'
  return {
    games: list.length,
    wins: contested.filter(p => p.seat.place === 1).length,
    contested: contested.length,
    livesTaken: sum(played.map(p => p.seat.livesTaken)),
    killerDarts: killers.length ? round1(sum(killers.map(k => k.darts)) / killers.length) : null,
    fastestKiller: killers.length ? Math.min(...killers.map(k => k.darts)) : null,
    ownHits: sum(played.map(p => p.seat.taken.at(p.me) ?? 0)),
    ring,
    numbers: numbers.slice(0, TOP_NUMBERS),
    victims: victimsOf(played),
    killerGames: killers
      .slice(-LAST_GAMES)
      .map(k => ({ darts: k.darts, gameId: k.p.game.id, finishedAt: k.p.game.finished_at.toISOString() })),
    ends: endsOf(played),
    insights: [bestNumberInsight(numbers), fastestInsight(played), ownInsight(played)].filter(i => i !== null),
  }
}
