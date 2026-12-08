import { describe, expect, it } from 'vitest'
import { DEFAULT_PROFILE, ruleKey } from './profile.js'
import { RESET_AFTER_MS, resetBlocked, resetDelay } from './reset.js'
import { ruleSchema } from './ruleSchema.js'
import type { Rule } from './types.js'

const rule = (over: Partial<Rule> & { trigger: Rule['when']['trigger'] }): Rule => ({
  when: { trigger: over.trigger, seats: 'any' },
  type: over.type ?? 'scene',
  enabled: true,
  look: { color: '#ffffff', fx: 0, bri: 255 },
  ...(over.holdMs !== undefined && { holdMs: over.holdMs }),
  ...(over.resetAfterMs !== undefined && { resetAfterMs: over.resetAfterMs }),
})

describe('which effects may reset the board', () => {
  it('the ones that play on a clear board; not with darts on it or during the takeout', () => {
    for (const t of ['turn', 'lobby', 'takeout.finished', 'calibration.finished'] as const) expect(resetBlocked(t)).toBeNull()
    for (const t of ['visit', 'bust', 'checkout', 'game.won', 'cricket.closed', 'dungeon.hit'] as const)
      expect(resetBlocked(t)).toMatch(/darts are on the board/)
    expect(resetBlocked('takeout.started')).toMatch(/during the takeout/)
  })

  it('the built-in profile resets only after the seat colour, by default', () => {
    expect(DEFAULT_PROFILE.rules.filter(r => r.resetAfterMs !== undefined).map(ruleKey)).toEqual(['turn|mine||'])
    expect(DEFAULT_PROFILE.rules.find(r => r.resetAfterMs)?.resetAfterMs).toBe(RESET_AFTER_MS.default)
  })

  it('waits the settle time after a scene, and after the flash and its settle time for a flash', () => {
    expect(resetDelay(rule({ trigger: 'turn', resetAfterMs: 1500 }))).toBe(1500)
    expect(resetDelay(rule({ trigger: 'calibration.finished', type: 'flash', holdMs: 3000, resetAfterMs: 1000 }))).toBe(4000)
    expect(resetDelay(rule({ trigger: 'turn' }))).toBeNull()
    // A stored reset on an effect that plays with darts on the board never fires
    expect(resetDelay(rule({ trigger: 'bust', resetAfterMs: 1500 }))).toBeNull()
  })

  it('a saved or imported rule keeps its reset only where it may reset, moved into range', () => {
    expect(ruleSchema.parse(rule({ trigger: 'turn', resetAfterMs: 99_999 })).resetAfterMs).toBe(RESET_AFTER_MS.max)
    expect(ruleSchema.parse(rule({ trigger: 'bust', resetAfterMs: 1500 }))).not.toHaveProperty('resetAfterMs')
  })
})
