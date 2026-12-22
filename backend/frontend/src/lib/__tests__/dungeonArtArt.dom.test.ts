import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'
import ArtifactArt from '$lib/components/dungeon/ArtifactArt.svelte'
import { artLibrary } from '$lib/dungeon/art/library'
import { fireArtifact } from '$lib/dungeon/art/trigger'
import { forceReducedMotion } from '$lib/dungeon/fx/effects'

const item = (slug: string, kind: 'png' | 'gif', durationMs: number | null) => ({
  slug,
  name: slug,
  kind,
  width: 48,
  height: 48,
  bytes: 10,
  durationMs,
  etag: `e-${slug}`,
  createdAt: '2026-12-03T00:00:00Z',
  uses: [],
})

// Tinderbox is fire-potion (an animated image) and Spiked Buckler cursed-skull in the content
describe('ArtifactArt', () => {
  let target: HTMLElement
  let app: ReturnType<typeof mount>
  let objectUrls: number
  const img = () => target.querySelector<HTMLImageElement>('[data-testid="artifact-art"]')
  const settle = async () => {
    await vi.advanceTimersByTimeAsync(0)
    await tick()
    flushSync()
  }
  const draw = (id: 'tinderbox' | 'spikedBuckler' | 'pinCushion', scale = 3, outline: string | null = null) => {
    app = mount(ArtifactArt, { target, props: { id, scale, outline } })
    flushSync()
  }

  beforeEach(() => {
    vi.useFakeTimers()
    objectUrls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob(['GIF89a'])) })),
    )
    URL.createObjectURL = () => `blob:gif-${++objectUrls}`
    URL.revokeObjectURL = () => {}
    forceReducedMotion(false)
    artLibrary.set({ items: [item('fire-potion', 'gif', 700), item('cursed-skull', 'png', null)], max: 500, loaded: true })
    target = document.createElement('div')
    document.body.append(target)
  })
  afterEach(() => {
    void unmount(app)
    target.remove()
    forceReducedMotion(null)
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('shows the still, in whole pixels, until its artifact triggers', () => {
    draw('tinderbox')
    expect(img()!.getAttribute('src')).toBe('/api/dungeon/art/fire-potion.png?v=e-fire-potion')
    expect(img()!.width).toBe(48)
  })

  it('outlines the picture’s silhouette, not its box: one art pixel each way, never diagonally', () => {
    draw('tinderbox', 8, '#e8862a')
    expect(img()!.style.boxShadow).toBe('')
    const id = /url\(#(.+)\)/.exec(img()!.style.filter)?.[1]
    const filter = target.querySelector(`filter[id="${id}"]`)!
    expect([...filter.querySelectorAll('feOffset')].map(o => [o.getAttribute('dx'), o.getAttribute('dy')])).toEqual([
      ['2', '0'],
      ['-2', '0'],
      ['0', '2'],
      ['0', '-2'],
    ])
    expect(filter.querySelector('feFlood')!.getAttribute('flood-color')).toBe('#e8862a')
  })

  it('is about as big as the sprite it replaces at every call site scale', () => {
    // [scale, the sprite's pixels, the art's]: scale 2 (party, panels) 28 -> 24, 3 (chips, loadout) 42 -> 48, 4 (treasure, popup) 56 -> 48
    for (const [scale, size] of [
      [1.5, 24],
      [2, 24],
      [3, 48],
      [4, 48],
      [8, 96],
    ] as const) {
      draw('tinderbox', scale)
      expect(img()!.width).toBe(size)
      void unmount(app)
      target.replaceChildren()
    }
    app = mount(ArtifactArt, { target, props: { id: 'tinderbox' } })
  })

  it('plays the GIF once on a trigger of its own artifact, then goes back to the still', async () => {
    draw('tinderbox')
    fireArtifact('spikedBuckler')
    await settle()
    expect(img()!.getAttribute('src')).toContain('.png')
    fireArtifact('tinderbox')
    await settle()
    expect(img()!.getAttribute('src')).toBe('blob:gif-1')
    await vi.advanceTimersByTimeAsync(700)
    flushSync()
    expect(img()!.getAttribute('src')).toContain('.png')
    fireArtifact('tinderbox')
    await settle()
    expect(img()!.getAttribute('src')).toBe('blob:gif-2')
  })

  it('does not play a trigger that fired before it was drawn', async () => {
    fireArtifact('tinderbox')
    draw('tinderbox')
    await settle()
    expect(img()!.getAttribute('src')).toContain('.png')
  })

  it('flashes a ring instead of animating with reduced motion', async () => {
    forceReducedMotion(true)
    draw('tinderbox')
    fireArtifact('tinderbox')
    await settle()
    expect(img()!.hasAttribute('data-ring')).toBe(true)
    expect(img()!.getAttribute('src')).toContain('.png')
    await vi.advanceTimersByTimeAsync(700)
    flushSync()
    expect(img()!.hasAttribute('data-ring')).toBe(false)
  })

  it('never animates a still image: a ring only', async () => {
    draw('spikedBuckler')
    fireArtifact('spikedBuckler')
    await settle()
    expect(img()!.hasAttribute('data-ring')).toBe(true)
    expect(img()!.getAttribute('src')).toBe('/api/dungeon/art/cursed-skull.png?v=e-cursed-skull')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('falls back to its pixel sprite when the library does not have the image', () => {
    artLibrary.set({ items: [], max: 500, loaded: true })
    draw('tinderbox')
    expect(img()).toBeNull()
    expect(target.querySelector('svg, canvas, [role="img"], span')).not.toBeNull()
  })
})
