import { describe, it, expect } from 'vitest'
import { LENS_DEFAULTS, LENS_KEY, loadLensPrefs, saveLensPrefs } from '../lensPrefs.svelte.js'

const store = (raw: string | null) => ({ getItem: (k: string) => (k === LENS_KEY ? raw : null) })

describe('the lens settings on this device', () => {
  it('start at 3x, medium, above the finger, with the name and the buzz, no snapping', () => {
    expect(loadLensPrefs(store(null))).toEqual({ zoom: 3, size: 'medium', touch: 'above', label: true, snap: false, haptic: true })
    expect(loadLensPrefs(null)).toEqual(LENS_DEFAULTS)
  })

  it('come back as they were kept', () => {
    const kept: Record<string, string> = {}
    const prefs = { zoom: 5, size: 'large', touch: 'side', label: false, snap: true, haptic: false } as const
    saveLensPrefs({ setItem: (k, v) => (kept[k] = v) }, prefs)
    expect(loadLensPrefs(store(kept[LENS_KEY]))).toEqual(prefs)
  })

  it('fall back one by one on what is not theirs', () => {
    const p = loadLensPrefs(store(JSON.stringify({ zoom: 7, size: 'huge', touch: 'side', label: 'yes', snap: true, extra: 1 })))
    expect(p).toEqual({ ...LENS_DEFAULTS, touch: 'side', snap: true })
    expect(loadLensPrefs(store('not json'))).toEqual(LENS_DEFAULTS)
  })
})
