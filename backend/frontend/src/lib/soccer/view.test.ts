import { describe, it, expect } from 'vitest'
import { goalsOf, keyMoments, pct, sideSeats, soccerMeta, turnResult, turnTrail, winningStory, type SoccerTurn } from './view'
import type { SoccerGame } from '../api/game-ws'

const turn = (
  seat: number,
  ballBefore: number | null,
  ballAfter: number | null,
  ...darts: [string, SoccerTurn['darts'][number]['outcome']][]
): SoccerTurn => ({
  seat,
  side: seat,
  ballBefore,
  ballAfter,
  darts: darts.map(([label, outcome]) => ({ label, outcome })),
})

describe('Dart Soccer view helpers', () => {
  it('says what a turn did and which darts mattered', () => {
    const t = turn(0, null, 0, ['S25', 'ball'], ['D20', 'goal'], ['S1', 'none']).darts
    expect(turnResult(t)).toBe('Ball + goal')
    expect(turnTrail(t)).toBe('S25, then D20')
    expect(
      turnResult([
        { label: 'D16', outcome: 'goal' },
        { label: 'D8', outcome: 'goal' },
      ]),
    ).toBe('2 goals')
    expect(turnResult([{ label: 'D25', outcome: 'ball' }])).toBe('Ball won')
    expect(turnResult([{ label: 'D16', outcome: 'wasted' }])).toBe('—')
    expect(turnResult([{ label: 'D16', outcome: 'repeat' }])).toBe('Already scored')
  })
  it('splits the seats by side and rounds a share', () => {
    expect(sideSeats([0, 1, 0, 1])).toEqual([
      [0, 2],
      [1, 3],
    ])
    expect(pct(10, 48)).toBe('21%')
    expect(pct(0, 0)).toBe('—')
  })
  it('names the header line with the turn being thrown', () => {
    expect(soccerMeta({ cfg: { goals: 10, unique: false }, turns: [turn(0, null, null)], phase: 'game' } as SoccerGame)).toBe(
      'First to 10 · Turn 2',
    )
    expect(soccerMeta({ cfg: { goals: 10, unique: true }, turns: [], phase: 'game' } as unknown as SoccerGame)).toBe(
      'First to 10 · unique doubles · Turn 1',
    )
  })
  it('lists the goals with the score after each, and the key moments', () => {
    const turns = [
      turn(0, null, 0, ['S25', 'ball'], ['D20', 'goal'], ['D5', 'goal']),
      turn(1, 0, 1, ['S25', 'ball'], ['D25', 'goal']),
      turn(0, 1, 0, ['D25', 'ball'], ['D16', 'goal'], ['D16', 'goal']),
      turn(1, 0, 0),
      turn(0, 0, 0, ['D16', 'goal']),
    ]
    expect(goalsOf(turns).map(g => g.score)).toEqual([
      [1, 0],
      [2, 0],
      [2, 1],
      [3, 1],
      [4, 1],
      [5, 1],
    ])
    expect(keyMoments(turns, 0)).toEqual([
      { side: 0, label: 'Fast start', text: '2–0 in turn 1 · D20 · D5' },
      { side: 0, label: 'Goal run', text: '3 in a row · 2 – 1 to 5 – 1' },
      { side: 1, label: 'Bullseye goal', text: 'Bull, then bullseye in turn 2' },
      { side: 0, label: 'Winner', text: 'D16 in turn 5' },
    ])
    expect(winningStory(turns, 0)).toEqual({ ballTurn: 3, back: true, double: 'D16' })
  })
})
