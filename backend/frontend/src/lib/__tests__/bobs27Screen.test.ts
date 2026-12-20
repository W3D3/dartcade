import { describe, it, expect } from 'vitest'
import { render } from 'svelte/server'
import Bobs27Visit from '../components/bobs27/Bobs27Visit.svelte'
import Bobs27Player from '../components/bobs27/Bobs27Player.svelte'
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
    { score: 7, out: null, place: null, visits: [] },
    { score: -3, out: 4, place: null, visits: [] },
  ],
  bullOff: null,
  currentVisitDarts: [],
  totalDarts: [],
  totalVisits: [],
  ...o,
})
const who = { name: 'Ann', face: null } as never

describe("Bob's 27 match screen", () => {
  it('warns when a miss of the round would put the thrower out', () => {
    const out = render(Bobs27Visit, { props: { game: game() } }).body
    expect(out).toContain('D5')
    expect(out).toContain('Miss = out')
    expect(out).toContain('−10')
  })
  it('shows what the hits added once the round is safe', () => {
    const d = { segment: { name: 'D5', number: 5, bed: 'Double', multiplier: 2 }, score: 10 } as const
    const out = render(Bobs27Visit, { props: { game: game({ hits: 1, currentVisitDarts: [d] }) } }).body
    expect(out).toContain('+10')
    expect(out).toContain('Dart 1: hit')
    expect(out).not.toContain('Miss = out')
  })
  it('marks a player who went below zero as out, and where', () => {
    const out = render(Bobs27Player, { props: { game: game(), seat: 1, who, active: false, upNext: false, variant: 'panel' } }).body
    expect(out).toContain('Out on D4')
  })
})
