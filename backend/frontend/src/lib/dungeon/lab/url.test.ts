import { describe, expect, it } from 'vitest'
import { defaultState, fromHash, fromJson, hashFor, toJson } from './url'

describe('the lab address', () => {
  it('round-trips the whole state through the hash', () => {
    const s = defaultState()
    s.entry = 'fx.crit'
    s.values = { ...s.values, seed: 42, flip: true, side: 'hero', index: 1 }
    s.seq = [
      { key: 0, id: 'pop.visit', values: { visit: 'D20, T19, miss' } },
      { key: 1, id: 'fx.burn', values: { ...s.values, seed: 7 } },
    ]
    s.cast = { heroes: ['mage'], enemies: ['ghost', 'slime'] }
    s.speed = 0.25
    s.zoom = 3
    s.bg = 'checker'
    s.reduced = true
    s.loop = true
    expect(fromHash(hashFor(s))).toEqual(s)
    expect(fromJson(toJson(s))).toEqual(s)
  })

  it('is not the lab for another tab', () => {
    expect(fromHash('#/admin/dungeon')).toBeNull()
  })

  it('falls back per field and drops what the registry does not know', () => {
    const s = fromJson(
      JSON.stringify({
        entry: 'gone',
        speed: 3,
        zoom: 9,
        seq: [
          { id: 'gone', values: {} },
          { id: 'fx.hit', values: { seed: 99999 } },
        ],
      }),
    )
    expect(s.entry).toBe(defaultState().entry)
    expect(s.speed).toBe(1)
    expect(s.zoom).toBe(1)
    expect(s.seq).toHaveLength(1)
    expect(s.seq[0].values.seed).toBe(9999)
    expect(fromJson('nonsense')).toEqual(defaultState())
  })
})
