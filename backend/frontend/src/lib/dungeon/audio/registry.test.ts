import { describe, expect, it } from 'vitest'
import { sfxFiles, trackFile } from './assets'
import { MUSIC, MUSIC_SCENE, SCENES, SFX_IDS, SFX, TRACK_IDS } from './registry'

// The registry and the files on disk must agree, so a missing or stray sound shows up here, not as silence in a run
describe('the sound registry', () => {
  it('has a file for every sound effect', () => {
    expect(SFX_IDS.filter(id => sfxFiles(id).length === 0)).toEqual([])
  })

  it('has a file for every music track', () => {
    expect(TRACK_IDS.filter(id => trackFile(id) === null)).toEqual([])
  })

  it('plays a track in every scene', () => {
    expect(SCENES.filter(s => !Object.hasOwn(MUSIC, MUSIC_SCENE[s]))).toEqual([])
  })

  it('has no file that no id points at', () => {
    const files = import.meta.glob('../../assets/dungeon/audio/{sfx,music}/*.{ogg,mp3,wav}')
    const known = new Set([...SFX_IDS.flatMap(id => sfxFiles(id).map(f => f.name)), ...TRACK_IDS])
    const stray = Object.keys(files)
      .map(p => /([^/]+)\.(ogg|mp3|wav)$/.exec(p)?.[1] ?? p)
      .filter(name => !known.has(name))
    expect(stray).toEqual([])
  })

  it('keeps every effect inside sane limits', () => {
    for (const [id, s] of Object.entries(SFX)) {
      expect(s.volume, id).toBeGreaterThan(0)
      expect(s.volume, id).toBeLessThanOrEqual(1)
      expect(s.maxVoices, id).toBeGreaterThanOrEqual(1)
      expect(s.pitch, id).toBeLessThan(0.2)
    }
  })
})
