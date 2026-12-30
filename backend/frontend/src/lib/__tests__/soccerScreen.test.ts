import { describe, it, expect } from 'vitest'
import { render } from 'svelte/server'
import SoccerSide from '../components/soccer/SoccerSide.svelte'
import SoccerTurnBar from '../components/soccer/SoccerTurnBar.svelte'
import SoccerScoreboard from '../components/soccer/SoccerScoreboard.svelte'
import SoccerDoubles from '../components/soccer/SoccerDoubles.svelte'
import SoccerGoalRing from '../components/soccer/SoccerGoalRing.svelte'
import { eventCalls } from '../caller/calls'
import { soccerSlots } from '../dartSlots'
import { heldBall } from '$shared/soccer'
import type { SoccerGame } from '../api/game-ws'

const side = (o: Partial<SoccerGame['sides'][number]> = {}): SoccerGame['sides'][number] => ({
  goals: 0,
  shots: 0,
  ballWins: 0,
  bullseyeWins: 0,
  bullseyeGoals: 0,
  wasted: 0,
  repeats: 0,
  turnsWithBall: 0,
  turns: 0,
  longestRun: 0,
  topDouble: null,
  place: null,
  ...o,
})
const game = (o: Partial<SoccerGame> = {}): SoccerGame => ({
  cfg: { goals: 10, unique: false },
  phase: 'game',
  currentPlayer: 0,
  nextPlayer: 1,
  winner: null,
  visitLocked: false,
  ball: 0,
  teamOf: [0, 1],
  goals: [6, 5],
  darts: [],
  turns: [],
  scored: [[], []],
  sides: [
    side({ goals: 6, shots: 29, turnsWithBall: 10, turns: 20 }),
    side({ goals: 5, shots: 29, ballWins: 4, bullseyeWins: 1, turnsWithBall: 10, turns: 20 }),
  ],
  bullOff: null,
  currentVisitDarts: [],
  totalDarts: [],
  totalVisits: [],
  ...o,
})
const who = { name: 'Christoph', face: null } as never

describe('Dart Soccer match screen', () => {
  it("shows the thrower's goals, the ball and their possession and goal rate", () => {
    const out = render(SoccerSide, { props: { game: game(), side: 0, who, active: true, upNext: false } }).body
    expect(out).toContain('Has the ball')
    expect(out).toContain('50%')
    expect(out).toContain('21%')
    expect(out).toContain('Christoph, 6 goals, has the ball')
  })
  it('a side throwing without the ball defends and counts its ball wins', () => {
    const out = render(SoccerSide, {
      props: { game: game({ currentPlayer: 1, nextPlayer: 0 }), side: 1, who, active: true, upNext: false },
    }).body
    expect(out).toContain('Defending')
    expect(out).toContain('Ball wins')
    expect(out).toContain('3 bulls · 1 bullseye')
  })
  it('the side waiting without the ball needs a bull to win it, back once it had it', () => {
    const won = { seat: 1, side: 1, ballBefore: null, ballAfter: 1, darts: [{ label: 'S25', outcome: 'ball' as const }] }
    expect(render(SoccerSide, { props: { game: game(), side: 1, who, active: false, upNext: true } }).body).toContain(
      'Needs a bull to win the ball<',
    )
    const out = render(SoccerSide, { props: { game: game({ turns: [won] }), side: 1, who, active: false, upNext: true } }).body
    expect(out).toContain('Needs a bull to win the ball back')
  })
  it('the turn bar calls a goal and shows the score from the thrower', () => {
    const g = game({ darts: [{ label: 'D16', outcome: 'goal' }] })
    const out = render(SoccerTurnBar, { props: { game: g } }).body
    expect(out).toContain('Goal')
    expect(out).toContain('6 – 5')
  })
  it('the phone scoreboard puts the ball chip on the side that has it', () => {
    const out = render(SoccerScoreboard, { props: { game: game(), who: [who, { name: 'Lena', face: null } as never] } }).body
    expect(out).toContain('Christoph 6, Lena 5')
    expect(out).toContain('needs a bull')
  })
  it('the slots say what each dart did and what to aim at next', () => {
    const d = (name: string, number: number, multiplier: number) => ({ segment: { name, number, multiplier }, score: number * multiplier })
    const slots = soccerSlots({
      darts: [d('D16', 16, 2), d('S20', 20, 1)],
      outcomes: ['goal', 'none'],
      withBall: [true, true],
      hasBall: true,
      locked: false,
    })
    expect(slots.map(s => [s.label, s.points || s.foot])).toEqual([
      ['D16', 'Goal'],
      ['S20', 'No goal'],
      ['D', 'Any double'],
    ])
    expect(soccerSlots({ darts: [], outcomes: [], withBall: [], hasBall: false, locked: false })[0]).toMatchObject({
      label: '25',
      foot: 'Bull wins the ball',
    })
  })
  it('a dart without the ball is never called a missed shot', () => {
    const d = (name: string, number: number, multiplier: number) => ({ segment: { name, number, multiplier }, score: number * multiplier })
    const slots = soccerSlots({
      darts: [d('S20', 20, 1), d('D16', 16, 2), d('S25', 25, 1)],
      outcomes: ['none', 'wasted', 'ball'],
      withBall: heldBall(['none', 'wasted', 'ball'], true),
      hasBall: true,
      locked: false,
    })
    expect(slots.slice(0, 3).map(s => s.points || s.foot)).toEqual(['Ball not won', 'Double wasted', 'Ball won'])
    expect(soccerSlots({ darts: [d('S20', 20, 1)], outcomes: ['none'], withBall: [true], hasBall: true, locked: false })[0].points).toBe(
      'No goal',
    )
  })
  it('unique doubles: a repeat says Already scored, and the next dart needs a new double', () => {
    const d = { segment: { name: 'D16', number: 16, multiplier: 2 }, score: 32 }
    const slots = soccerSlots({ darts: [d], outcomes: ['repeat'], withBall: [true], hasBall: true, unique: true, locked: false })
    expect(slots.slice(0, 2).map(s => [s.label, s.points || s.foot])).toEqual([
      ['D16', 'Already scored'],
      ['D', 'A new double'],
    ])
  })
  it('unique doubles: the row shows which of the 21 doubles the side has scored', () => {
    const out = render(SoccerDoubles, { props: { scored: ['D20', 'D25'], side: 0 } }).body
    expect(out).toContain('Doubles scored: 2 of 21')
    expect(out).toContain('D20: scored')
    expect(out).toContain('Bullseye: scored')
    expect(out).toContain('D1: open')
    const row = render(SoccerSide, {
      props: { game: game({ cfg: { goals: 10, unique: true }, scored: [['D16'], []] }), side: 0, who, active: true, upNext: false },
    }).body
    expect(row).toContain('Doubles scored: 1 of 21')
  })
  it('the goal ring lights only the doubles still open', () => {
    const out = render(SoccerGoalRing, { props: { open: ['D1', 'D25'] } }).body
    expect(out.match(/data-goal=/g)).toHaveLength(2)
    expect(out).toContain('data-goal="D25"')
  })
})

describe('the caller at Dart Soccer', () => {
  const snap = (g: SoccerGame) => ({ gameId: 'soccer', game: g }) as never
  const dart = (outcome: 'goal' | 'ball' | 'none') => ({ label: 'D16', outcome }) as SoccerGame['darts'][number]
  it('calls a goal, the ball won and game shot, and nothing for a dart that did nothing', () => {
    const before = game()
    expect(eventCalls(snap(before), snap(game({ darts: [dart('goal')] })))).toEqual([['goal']])
    expect(eventCalls(snap(before), snap(game({ darts: [dart('ball')] })))).toEqual([['ball_won']])
    expect(eventCalls(snap(before), snap(game({ darts: [dart('none')] })))).toEqual([])
    expect(eventCalls(snap(before), snap(game({ darts: [dart('goal')], winner: 0 })))).toEqual([['gameshot']])
  })
})
