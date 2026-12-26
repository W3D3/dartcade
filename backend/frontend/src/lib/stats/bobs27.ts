// The Bob's 27 stats page's wording (Stats-Bobs27.dc.html): its row of numbers, where games end and
// the line under the best game, from GET /api/stats/bobs27.
import type { Bobs27Stats } from '$lib/api'
import { dayMonth, plural } from '$lib/fmt'
import type { ModeTile } from './modes'
import type { BarItem } from './view'
import { pct } from './trend'
import { BULL, targetLabel } from '$shared/bobs27'
import { deltaText, scoreText } from '$lib/bobs27/view'

/** "Finished all 21", or "Played every double" when the games had different lengths. */
const finishedLabel = (s: Bobs27Stats) => (s.rounds === null ? 'Played every double' : `Finished all ${s.rounds}`)

export function bobs27Tiles(s: Bobs27Stats): ModeTile[] {
  return [
    { label: 'Average score', value: s.average === null ? '–' : String(Math.round(s.average)), sub: plural(s.games, 'game') },
    {
      label: 'Best score',
      value: s.best ? scoreText(s.best.score) : '–',
      sub: s.best ? `personal best · ${dayMonth(new Date(s.best.finishedAt))}` : 'personal best',
    },
    { label: 'Doubles hit', value: pct(s.darts ? s.hits / s.darts : null), sub: `${s.hits} of ${plural(s.darts, 'dart')}` },
    { label: finishedLabel(s), value: String(s.ends.finished), sub: `of ${plural(s.games, 'game')}` },
  ]
}

/** Finished, then out by bands of doubles: "Out at D1–D5", "Out at D16–Bull". */
export function endItems(s: Bobs27Stats): BarItem[] {
  const rows: [string, string, number][] = [
    ['finished', finishedLabel(s), s.ends.finished],
    ...s.ends.out.map((b): [string, string, number] => [`out-${b.from}`, `Out at ${targetLabel(b.from)}–${targetLabel(b.to)}`, b.games]),
  ]
  const most = Math.max(1, ...rows.map(r => r[2]))
  return rows.map(([key, name, n]) => ({ key, name, fill: n / most, value: String(n), bright: key === 'finished' }))
}

/** Which tone each column takes: the server's best double in lime, its weakest in red, the rest grey. */
export const doubleTones = (s: Bobs27Stats): ('best' | 'worst' | 'plain')[] =>
  s.doubles.map(d => (d.target === s.bestDouble ? 'best' : d.target === s.weakestDouble ? 'worst' : 'plain'))

const NUMBER = ['No', 'One', 'Two', 'Three']

/** Under the best game: its misses ("Only two misses: D11 and D16.") and how the bull round went. */
export function bestGameLine(game: NonNullable<Bobs27Stats['bestGame']>): string {
  const misses = game.rounds.filter(r => r.hits === 0).map(r => targetLabel(r.target))
  const missed =
    misses.length === 0
      ? 'A hit on every double.'
      : misses.length <= 2
        ? `Only ${NUMBER[misses.length].toLowerCase()} ${misses.length === 1 ? 'miss' : 'misses'}: ${misses.join(' and ')}.`
        : `${plural(misses.length, 'round')} without a hit.`
  const last = game.rounds.at(-1)
  const bull =
    last && last.target === BULL && last.hits > 0 ? ` Bull hit for ${deltaText(last.delta)} to finish on ${scoreText(game.score)}.` : ''
  return missed + bull
}
