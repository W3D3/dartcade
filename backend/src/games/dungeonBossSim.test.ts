import { describe, expect, it } from 'vitest'
import { winRate } from './dungeonBossSim.js'

describe('the Warden against simulated players', () => {
  it('a 60-average solo player wins it more often than not, a 20-average one seldom', () => {
    expect(winRate({ players: 1, average: 60, fights: 60 })).toBeGreaterThan(0.5)
    expect(winRate({ players: 1, average: 20, fights: 60 })).toBeLessThan(0.5)
  })
})
