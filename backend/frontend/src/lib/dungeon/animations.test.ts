import { describe, expect, it } from 'vitest'
import { ENEMIES } from '$shared/dungeon/content/enemies'
import { ANIMATIONS, ATTACKS, CATEGORIES, defaultsOf, normalize } from './animations'
import { FX } from './fx/effects'
import { FxClock } from './fx/clock'
import type { LabScene } from './animations'

describe('the animation registry', () => {
  it('has an entry for every attack of every enemy in the content registries', () => {
    const covered = new Set(ANIMATIONS.flatMap(a => a.attacks ?? []))
    const missing = Object.values(ENEMIES)
      .flatMap(e => e.pattern.map(p => p.name))
      .filter(n => !covered.has(n))
    expect(
      missing,
      `Enemy attacks without a lab entry: add a line to ATTACKS in lib/dungeon/animations.ts for ${missing.join(', ')}`,
    ).toEqual([])
    expect(Object.keys(ATTACKS).filter(n => !Object.values(ENEMIES).some(e => e.pattern.some(p => p.name === n)))).toEqual([])
  })

  it('has a hit effect entry for every effect kind the stage can play', () => {
    for (const kind of Object.keys(FX))
      expect(
        ANIMATIONS.find(a => a.id === `fx.${kind}`),
        kind,
      ).toBeDefined()
  })

  it('has unique ids, known categories and a description each', () => {
    expect(new Set(ANIMATIONS.map(a => a.id)).size).toBe(ANIMATIONS.length)
    for (const a of ANIMATIONS) {
      expect(CATEGORIES).toContain(a.category)
      expect(a.description.length, a.id).toBeGreaterThan(10)
    }
  })

  it('gives every parameter a default inside its own bounds', () => {
    for (const a of ANIMATIONS) {
      const d = defaultsOf(a.params)
      expect(normalize(a.params, d), a.id).toEqual(d)
      for (const [k, p] of Object.entries(a.params)) {
        if (p.type === 'number') expect(d[k]).toBeGreaterThanOrEqual(p.min)
        if (p.type === 'select') expect(p.options).toContain(d[k])
      }
    }
  })

  it('clamps and repairs what a shared link carries', () => {
    const a = ANIMATIONS.find(x => x.id === 'fx.hit')!
    expect(normalize(a.params, { seed: 1e9, palette: 'nope', flip: 'yes' })).toMatchObject({ seed: 9999, palette: 'default', flip: false })
  })

  it('plays every entry to its end on the clock, with its defaults', async () => {
    for (const a of ANIMATIONS) {
      const clock = new FxClock()
      const calls: string[] = []
      const scene = new Proxy({} as LabScene, {
        get: (_, k) => (k === 'playVisit' ? (_v: string, done: () => void) => (done(), () => {}) : () => void calls.push(String(k))),
      })
      const h = a.play({ clock, scene }, defaultsOf(a.params))
      for (let i = 0; i < 400; i++) clock.pump(1 / 60)
      await h.done
      expect(clock.idle, a.id).toBe(true)
    }
  })
})
