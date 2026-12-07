import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import ForestBackdrop from '$lib/components/dungeon/ForestBackdrop.svelte'
import { FOREST_LAYERS } from '$lib/dungeon/forest'
import DungeonBattleHost from './DungeonBattleHost.svelte'
import { game } from './dungeonFixtures'

function render(make: (target: HTMLElement) => Record<string, unknown>) {
  const target = document.createElement('div')
  document.body.append(target)
  const app = make(target)
  flushSync()
  return {
    target,
    done: () => {
      void unmount(app)
      target.remove()
    },
  }
}

describe('the Forest stage', () => {
  it('resolves the four layers, back to front', () => {
    expect(FOREST_LAYERS.map(l => l.id)).toEqual(['bg', 'far', 'mid', 'close'])
    expect(new Set(FOREST_LAYERS.map(l => l.src)).size).toBe(4)
    expect(FOREST_LAYERS.every(l => /\.png/.test(l.src))).toBe(true)
    const r = render(target => mount(ForestBackdrop, { target, props: { height: 282 } }))
    const layers = [...r.target.querySelectorAll<HTMLElement>('[data-layer]')]
    expect(layers.map(l => l.dataset.layer)).toEqual(['bg', 'far', 'mid', 'close'])
    expect(layers.map(l => l.style.backgroundImage.replaceAll('"', ''))).toEqual(FOREST_LAYERS.map(l => `url(${l.src})`))
    r.done()
  })

  it('drifts with transforms only and stands still with reduced motion', () => {
    const css = readFileSync(resolve(__dirname, '../components/dungeon/ForestBackdrop.svelte'), 'utf8')
    expect(css).toMatch(/@keyframes drift\s*{\s*to\s*{\s*transform:/)
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*{\s*\.layer\s*{\s*animation: none/)
    expect(css).toContain('image-rendering: pixelated')
  })

  it('pauses the drift while the tab is hidden', () => {
    const r = render(target => mount(ForestBackdrop, { target, props: { height: 282 } }))
    const root = r.target.querySelector('[data-testid="forest-backdrop"]')!
    expect(root.hasAttribute('data-paused')).toBe(false)
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
    flushSync()
    expect(root.hasAttribute('data-paused')).toBe(true)
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    r.done()
  })

  it('stands the heroes on the scene: the battle stage draws the backdrop and no card around a hero', () => {
    const r = render(target => mount(DungeonBattleHost, { target, props: { initial: game() } }))
    expect(r.target.querySelector('[data-testid="battle-stage"] [data-testid="forest-backdrop"]')).not.toBeNull()
    const plates = [...r.target.querySelectorAll<HTMLElement>('[data-testid="hero-plate"]')]
    expect(plates.length).toBeGreaterThan(0)
    for (const p of plates) {
      expect(p.className).not.toMatch(/\bbg-dg-panel\b|\bborder\b|\bborder-\d\b|\brounded-/)
      expect(p.textContent).toMatch(/\d+ \/ \d+/)
    }
    r.done()
  })
})
