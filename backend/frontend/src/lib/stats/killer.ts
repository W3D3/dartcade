// The Killer stats page's wording (Stats-Killer.dc.html): its row of numbers, the ring chart's
// title, how games ended and the closest rivalry, from GET /api/stats/killer.
import type { KillerStats } from '$lib/api'
import { plural } from '$lib/fmt'
import type { ModeTile } from './modes'
import type { BarItem } from './view'
import { pct } from './trend'

const RING: Record<KillerStats['ring'], string> = { double: 'Double', treble: 'Treble', segment: 'Number' }
export const ringTitle = (s: KillerStats): string => `${RING[s.ring]} hit rate`

export function killerTiles(s: KillerStats): ModeTile[] {
  return [
    { label: 'Wins', value: String(s.wins), sub: `of ${plural(s.contested, 'game')} · ${pct(s.contested ? s.wins / s.contested : null)}` },
    { label: 'Lives taken', value: String(s.livesTaken), sub: `${s.games ? (s.livesTaken / s.games).toFixed(1) : '–'} per game` },
    {
      label: 'Darts to become a killer',
      value: s.killerDarts === null ? '–' : s.killerDarts.toFixed(1),
      sub: s.fastestKiller === null ? 'average' : `average · best ${s.fastestKiller}`,
    },
    { label: `Own-${s.ring === 'segment' ? 'number' : s.ring} hits`, value: String(s.ownHits), sub: 'lives you took from yourself' },
  ]
}

export function victimItems(s: KillerStats): BarItem[] {
  const most = s.victims[0]?.taken ?? 0
  return s.victims.map((v, i) => ({
    key: v.name,
    name: v.name,
    fill: most ? v.taken / most : 0,
    value: i === 0 ? plural(v.taken, 'life', 'lives') : String(v.taken),
    bright: i === 0,
  }))
}

/** "Lena took 9 of your lives, more than anyone else.": only when one opponent took strictly the most. */
export function rivalryLine(s: KillerStats): string | null {
  const sorted = [...s.victims].sort((a, b) => b.lost - a.lost)
  const rival = sorted.at(0)
  const next = sorted.at(1)
  return rival && rival.lost > 0 && rival.lost > (next?.lost ?? 0)
    ? `${rival.name} took ${rival.lost} of your lives, more than anyone else.`
    : null
}

export function endItems(s: KillerStats): BarItem[] {
  const all: [string, string, number][] = [
    ['won', '1st · last one standing', s.ends.won],
    ['second', '2nd', s.ends.second],
    ['third', '3rd', s.ends.third],
    ['outFirst', 'Out first', s.ends.outFirst],
    ['other', 'Further back', s.ends.other],
  ]
  // Further back shows only when a game ended there (5 or more players)
  const rows = all.filter(([key, , n]) => key !== 'other' || n > 0)
  const most = Math.max(1, ...rows.map(r => r[2]))
  return rows.map(([key, name, n]) => ({ key, name, fill: n / most, value: String(n), bright: key === 'won' }))
}
