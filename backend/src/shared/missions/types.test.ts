import { describe, expect, it } from 'vitest'
import { GAUNTLET } from './fixtures.js'
import { MISSION_LIMITS, MissionSchema } from './types.js'

const withLimit = (timeLimit?: number) => MissionSchema.safeParse({ ...GAUNTLET, timeLimit }).success

describe('a mission time limit', () => {
  it('runs from 30 seconds to 24 hours, whole seconds', () => {
    expect(MISSION_LIMITS.timeLimit).toBe(24 * 3600)
    expect([30, 300, 600, 3600, 2 * 3600 + 900, 86400].map(withLimit)).toEqual(Array(6).fill(true))
    expect([29, 86401, 90.5].map(withLimit)).toEqual([false, false, false])
  })

  it('may be left out', () => {
    expect(withLimit(undefined)).toBe(true)
  })
})
