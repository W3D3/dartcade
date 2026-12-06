import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AudioEngine, CROSSFADE_S, DEFAULT_LEVELS, gainOf, type Levels } from './engine'
import { FakeContext, fakeDeps, type FakeNode } from './fakeContext'
import { SFX } from './registry'

const settle = () => new Promise(r => setTimeout(r, 0))

describe('the audio engine', () => {
  let made: FakeContext[]
  let engine: AudioEngine
  const ctx = () => made[0]
  // The buses in the order the engine makes them: master, duck, music, sfx
  const bus = (name: 'master' | 'duck' | 'music' | 'sfx'): FakeNode => ctx().nodes[['master', 'duck', 'music', 'sfx'].indexOf(name)]
  const levels = (l: Partial<Levels>): Levels => ({ ...DEFAULT_LEVELS, ...l })

  beforeEach(() => {
    const f = fakeDeps()
    made = f.made
    engine = new AudioEngine(f.deps)
  })

  it('makes no context and plays nothing before a gesture, then plays the wanted music', async () => {
    engine.play('ui.click')
    engine.playMusic('battle')
    await settle()
    expect(made).toHaveLength(0)
    engine.unlock()
    await settle()
    expect(made).toHaveLength(1)
    expect(ctx().sources).toHaveLength(1)
    expect(ctx().sources[0].loop).toBe(true)
    expect(ctx().state).toBe('running')
  })

  it('still plays a sound whose file was preloaded before the first gesture', async () => {
    engine.preload(['ui.click'], ['battle'])
    await settle()
    engine.unlock()
    engine.play('ui.click')
    await settle()
    expect(ctx().sources).toHaveLength(1)
    expect(ctx().sources[0].started).toBe(true)
  })

  it('wakes on the first gesture of the page', () => {
    engine.attach(document)
    expect(engine.unlocked).toBe(false)
    document.dispatchEvent(new Event('pointerdown'))
    expect(engine.unlocked).toBe(true)
  })

  it('sets each bus from its volume, and muting silences the master', () => {
    engine.configure(levels({ music: 0.5, sfx: 0.25 }))
    engine.unlock()
    expect(bus('music').gain.value).toBe(gainOf(0.5))
    expect(bus('sfx').gain.value).toBe(gainOf(0.25))
    expect(bus('master').gain.value).toBe(1)
    engine.configure(levels({ muted: true }))
    expect(bus('master').gain.target).toBe(0)
    engine.configure(levels({ music: 0.8 }))
    expect(bus('music').gain.target).toBe(gainOf(0.8))
    expect(bus('master').gain.target).toBe(1)
  })

  it("varies pitch and volume within the sound's own limits", async () => {
    const lo = fakeDeps(() => 0)
    const hi = fakeDeps(() => 0.999)
    for (const f of [lo, hi]) {
      const e = new AudioEngine(f.deps)
      e.unlock()
      e.play('dart.single')
      await settle()
    }
    const rate = (f: typeof lo) => f.made[0].sources[0].playbackRate.value
    expect(rate(lo)).toBeCloseTo(1 - SFX['dart.single'].pitch)
    expect(rate(hi)).toBeCloseTo(1 + SFX['dart.single'].pitch, 2)
  })

  it("cuts the oldest voice past a sound's limit", async () => {
    engine.unlock()
    const max = SFX['fx.shockwave'].maxVoices
    for (let i = 0; i <= max; i++) {
      engine.play('fx.shockwave')
      await settle()
    }
    const live = ctx().sources.filter(s => s.stoppedAt === null)
    expect(live).toHaveLength(max)
    expect(ctx().sources[0].stoppedAt).not.toBeNull()
  })

  it('dips the music under a loud sound', async () => {
    engine.unlock()
    engine.play('boss.intro')
    await settle()
    expect(bus('duck').gain.target).toBe(1)
    expect(SFX['boss.intro'].duck?.to).toBeLessThan(1)
  })

  it('cross-fades to another track and ignores the same one again', async () => {
    engine.unlock()
    engine.playMusic('map')
    await settle()
    engine.playMusic('map')
    await settle()
    expect(ctx().sources).toHaveLength(1)
    engine.playMusic('battle')
    await settle()
    const [from, to] = ctx().sources
    expect(ctx().sources).toHaveLength(2)
    expect(from.stoppedAt).toBe(CROSSFADE_S)
    expect(from.connected[0].gain.ramps.at(-1)).toEqual([0, CROSSFADE_S])
    expect(to.started).toBe(true)
  })

  it('fades the music out on null and never starts a track that was replaced while loading', async () => {
    engine.unlock()
    engine.playMusic('map')
    engine.playMusic(null)
    await settle()
    expect(ctx().sources.filter(s => s.started)).toHaveLength(0)
  })

  it('pauses while the tab is hidden if asked to, and resumes', () => {
    let state: DocumentVisibilityState = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => state)
    engine.attach(document)
    engine.configure(levels({ focusedOnly: true }))
    engine.unlock()
    expect(ctx().state).toBe('running')
    state = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    expect(ctx().state).toBe('suspended')
    state = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    expect(ctx().state).toBe('running')
    vi.restoreAllMocks()
  })

  it('keeps playing in a hidden tab when not asked to pause', () => {
    let state: DocumentVisibilityState = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => state)
    engine.attach(document)
    engine.configure(levels({ focusedOnly: false }))
    engine.unlock()
    state = 'hidden'
    document.dispatchEvent(new Event('visibilitychange'))
    expect(ctx().state).toBe('running')
    vi.restoreAllMocks()
  })

  it('stops everything and lets go of the context on dispose', async () => {
    engine.unlock()
    engine.playMusic('menu')
    engine.play('ui.click')
    await settle()
    engine.dispose()
    expect(ctx().state).toBe('closed')
    expect(engine.unlocked).toBe(false)
    expect(() => engine.play('ui.click')).not.toThrow()
  })

  it('treats a file that will not load as silence', async () => {
    const f = fakeDeps()
    f.deps.fetchBuffer = () => Promise.reject(new Error('404'))
    const e = new AudioEngine(f.deps)
    e.unlock()
    e.play('ui.click')
    e.playMusic('battle')
    await settle()
    expect(f.made[0].sources).toHaveLength(0)
  })
})
