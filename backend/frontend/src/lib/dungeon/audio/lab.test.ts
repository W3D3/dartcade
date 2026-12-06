import { describe, expect, it } from 'vitest'
import { PRESETS, SOUND_ENTRIES } from './lab'
import { SFX_IDS, TRACK_IDS, isSfx } from './registry'

describe('the sound lab list', () => {
  it('lists every track and every sound effect once', () => {
    expect(SOUND_ENTRIES.map(e => e.id).sort()).toEqual([...TRACK_IDS, ...SFX_IDS].sort())
  })

  it('finds a file for each of them, all still the placeholders', () => {
    expect(SOUND_ENTRIES.filter(e => e.source === 'missing').map(e => e.id)).toEqual([])
    expect(SOUND_ENTRIES.every(e => e.source === 'placeholder')).toBe(true)
  })

  it('plays only sounds of the registry, in order', () => {
    for (const p of PRESETS) {
      expect(
        p.steps.every(([, id]) => isSfx(id)),
        p.id,
      ).toBe(true)
      expect(
        p.steps.map(([ms]) => ms),
        p.id,
      ).toEqual([...p.steps.map(([ms]) => ms)].sort((a, b) => a - b))
    }
  })
})
