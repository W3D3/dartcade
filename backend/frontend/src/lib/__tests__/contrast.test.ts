import { describe, expect, it } from 'vitest'
import { contrastRatio, readableOn } from '$lib/contrast'
import { THEME } from '$lib/theme'
import { TEAM_COLORS } from '$shared/teams.js'

describe('contrast', () => {
  it('measures WCAG ratios', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21)
    expect(contrastRatio('#777777', '#777777')).toBe(1)
  })

  it('leaves every preset team colour as it is on the panel', () => {
    for (const c of TEAM_COLORS) expect(readableOn(c, THEME.surfacePanel)).toBe(c)
  })

  it('lightens a colour too dark for the panel just enough to read', () => {
    const shown = readableOn('#1a1a40', THEME.surfacePanel)
    expect(shown).not.toBe('#1a1a40')
    expect(contrastRatio(shown, THEME.surfacePanel)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(shown, THEME.surfacePanel)).toBeLessThan(6)
  })
})
