import { describe, it, expect } from 'vitest'
import { render } from 'svelte/server'
import Bobs27Card from '../components/bobs27/Bobs27Card.svelte'
import Bobs27Doubles from '../components/bobs27/Bobs27Doubles.svelte'
import Bobs27PhoneCard from '../components/bobs27/Bobs27PhoneCard.svelte'
import Bobs27SoloCard from '../components/bobs27/Bobs27SoloCard.svelte'
import Bobs27VisitTotal from '../components/bobs27/Bobs27VisitTotal.svelte'
import type { Bobs27Game } from '../api/game-ws'

const TARGETS = [...Array.from({ length: 20 }, (_, i) => i + 1), 25]
const game = (o: Partial<Bobs27Game> = {}): Bobs27Game => ({
  cfg: { bull: true, belowZero: 'out' },
  phase: 'game',
  round: 5,
  targets: TARGETS,
  currentPlayer: 0,
  nextPlayer: 1,
  winner: null,
  hits: 0,
  seats: [
    { score: 7, out: null, place: null, visits: [{ round: 4, darts: 3, hits: 0, delta: -8 }] },
    { score: -3, out: 4, place: null, visits: [{ round: 4, darts: 3, hits: 0, delta: -8 }] },
  ],
  bullOff: null,
  currentVisitDarts: [],
  totalDarts: [],
  totalVisits: [],
  ...o,
})
const who = { name: 'Ann', face: null }
const d5 = { segment: { name: 'D5', number: 5, bed: 'Double', multiplier: 2 }, score: 10 } as const
const card = (g: Bobs27Game, seat: number, active: boolean, upNext = false) =>
  render(Bobs27Card, { props: { game: g, seat, who, active, upNext, variant: 'row' } }).body

describe("Bob's 27 match screen", () => {
  it('first round: nothing played yet, every double still to come', () => {
    const g = game({ round: 1, seats: [{ score: 27, out: null, place: null, visits: [] }] })
    expect(card(g, 0, true)).toContain('Throwing')
    const strip = render(Bobs27Doubles, { props: { game: g, seat: 0 } }).body
    expect(strip).toContain('now')
    expect(strip).toContain('worth 40 a hit') // D20's title
  })
  it('one miss from out: the card says what the miss would do, the visit says must hit', () => {
    const out = card(game(), 0, true)
    expect(out).toContain('Must hit')
    expect(out).toContain('No hit on D5')
    expect(out).toContain('7 → −3')
    expect(out).toContain('one hit keeps Ann in')
    const visit = render(Bobs27VisitTotal, { props: { game: game() } }).body
    expect(visit).toContain('Must hit')
    expect(visit).toContain('−10')
  })
  it('a hit makes the round safe and shows what it added', () => {
    const g = game({ hits: 1, seats: [{ ...game().seats[0], score: 17 }, game().seats[1]], currentVisitDarts: [d5] })
    const out = card(g, 0, true)
    expect(out).not.toContain('Must hit')
    expect(out).toContain('+10')
    expect(out).toContain('1 hit · was 7')
    expect(render(Bobs27VisitTotal, { props: { game: g } }).body).toContain('+10')
  })
  it('mid-game: a waiting player shows their last round and doubles hit', () => {
    const waiting = card(
      game({
        seats: [{ score: 51, out: null, place: null, visits: [{ round: 4, darts: 3, hits: 2, delta: 16 }] }, game().seats[1]],
        currentPlayer: 1,
      }),
      0,
      false,
      true,
    )
    expect(waiting).toContain('Last visit')
    expect(waiting).toContain('2 hits on D4')
    expect(waiting).toContain('2 / 3')
    expect(waiting).toContain('Up next')
  })
  it('out: struck through with where it ended', () => {
    const out = card(game(), 1, false)
    expect(out).toContain('Out · D4')
    expect(out).toContain('Out at D4 · score went to −3 · 2nd')
    expect(render(Bobs27PhoneCard, { props: { game: game(), seat: 1, who, active: false } }).body).toContain('Out at D4')
  })
  it('solo: round, doubles hit, max from here and the personal best at this double', () => {
    const g = game({ seats: [{ score: 85, out: null, place: null, visits: [] }], round: 9, hits: 1, currentVisitDarts: [d5, d5] })
    const out = render(Bobs27SoloCard, {
      props: { game: g, who, best: { total: 473, scores: [29, 25, 31, 39, 49, 61, 47, 79, 143] } },
    }).body
    expect(out).toContain('9 / 21')
    expect(out).toContain('1,243')
    expect(out).toContain('473')
    expect(out).toContain('143 at D9 in that game')
    expect(out).toContain('+18 this visit · was 67')
  })
  it('finished: no target, no throwing pill', () => {
    const g = game({ phase: 'finished', seats: [{ score: 101, out: null, place: 1, visits: [] }] })
    const out = render(Bobs27SoloCard, { props: { game: g, who, best: null } }).body
    expect(out).not.toContain('Throwing')
    expect(out).not.toContain('TARGET')
  })
})
