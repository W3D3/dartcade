import { describe, expect, it } from 'vitest'
import { enemyChips, enemyTurnLines, stagedEnemy } from './battle'
import { fight, sampleTrace, type Cast } from './lab/sample'
import { beatsOf, fxOf, popAt } from './pop'
import { actionFx, STUNNED } from './attackFx'

// S1 on the clock's 1 (weak, moves it to 2), D2 (to 4), S4 (to 5): the third clock hit stuns it
const cast: Cast = { heroes: ['brawler'], enemies: ['clockmaster'] }
const trace = sampleTrace(cast, [
  [1, 1],
  [2, 2],
  [4, 1],
])
const before = fight(cast).battle.enemies[0]
// After each beat, what the plate and the board show
const staged = (n: number) => stagedEnemy(before, popAt(trace, n))
const landed = (dart: number) => beatsOf(trace).findIndex(b => b.kind === 'land' && b.dart === dart) + 1

describe('the Clockmaster dart by dart', () => {
  it('shows the clock as it stood before the next dart, and its marks with it', () => {
    expect(staged(0).clock).toEqual({ at: 1, streak: 0 })
    expect(staged(landed(0) - 1).clock).toEqual({ at: 1, streak: 0 })
    expect(staged(landed(0))).toMatchObject({
      clock: { at: 2, streak: 1 },
      weak: [{ number: 2 }],
      immune: [{ number: 15 }, { number: 17 }],
    })
    expect(staged(landed(1)).clock).toEqual({ at: 4, streak: 2 })
    expect(staged(landed(2)).clock).toEqual({ at: 5, streak: 0 })
  })

  it('is stunned only once the third hit lands, with the stars on that landing', () => {
    expect(staged(landed(2) - 1).stunned).toBe(false)
    expect(staged(landed(2)).stunned).toBe(true)
    expect(fxOf(beatsOf(trace)[landed(2) - 1], trace)).toEqual({ kind: 'stun', at: { enemy: 'e0' } })
  })

  it('reads the clock and the stun as plate chips: the number, its streak as pips, the stun', () => {
    expect(enemyChips(staged(landed(1))).find(c => c.kind === 'clock')).toMatchObject({ value: '4', pips: 2 })
    expect(enemyChips(staged(landed(2))).some(c => c.kind === 'stun')).toBe(true)
    expect(enemyChips(before).some(c => c.kind === 'stun')).toBe(false)
  })
})

describe('a stunned enemy’s turn', () => {
  const action = { uid: 'e0', id: 'midnightChime', fx: 'midnightChime', name: 'Midnight Chime', hits: [], block: 0, summoned: null }
  it('plays the stars, not its attack, and the log says it skipped it', () => {
    expect(actionFx({ ...action, stunned: true })).toBe(STUNNED)
    expect(actionFx({ ...action, stunned: false }).effect).toBe('shockwave')
    expect(
      enemyTurnLines(
        { actions: [{ ...action, stunned: true }], burns: [], blockBefore: [0] },
        ['Lena'],
        [{ uid: 'e0', name: 'Clockmaster' }],
      ),
    ).toEqual(['Clockmaster is stunned and skips Midnight Chime.'])
  })
})
