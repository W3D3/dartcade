import { describe, it, expect } from 'vitest'
import { GAME_MODES, listedMode, unlistedModes, visibleModes } from '$lib/gameModes'

describe('visibleModes', () => {
  it('hides a mode whose flag is off, keeps modes without a flag', () => {
    const ids = (on: boolean) => visibleModes(GAME_MODES, () => on).map(m => m.id)
    expect(ids(false)).not.toContain('minigolf')
    expect(ids(false)).toEqual(expect.arrayContaining(['atc', 'x01']))
    expect(ids(true)).toContain('minigolf')
  })
})

describe('listedMode', () => {
  it("keeps a saved mode the backend lists, and falls back from one it doesn't (Minigolf without its flag)", () => {
    const games = [{ id: 'atc' }, { id: 'x01' }]
    expect(listedMode('x01', games)).toBe('x01')
    expect(listedMode('minigolf', games)).toBe('atc')
  })
})

describe('unlistedModes', () => {
  it('names a shown, playable mode the backend list lacks (its flag turned on after the list loaded)', () => {
    const shown = visibleModes(GAME_MODES, () => true)
    expect(unlistedModes(shown, [{ id: 'atc' }])).toContain('defuse')
    expect(
      unlistedModes(
        shown,
        shown.map(m => ({ id: m.id })),
      ),
    ).toEqual([])
  })

  it('leaves out modes that are not playable yet', () => {
    const shown = visibleModes(GAME_MODES, () => true)
    expect(unlistedModes(shown, [])).not.toContain('halveit')
  })
})
