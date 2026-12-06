// The Dungeon's audio engine: two buses (music, sound effects) under a master mute, on one AudioContext made on
// the first user gesture (browsers keep it asleep before; until then only the wanted music is remembered and
// effects are dropped, as a late thud is worse than none). Files are fetched and decoded when first needed and
// kept. Effects vary pitch and volume a little, cap their voices per sound and can dip the music under them;
// tracks cross-fade. All audio pauses while the tab is hidden if asked to. Nothing here knows the game: the
// ids come from registry.ts, the files from assets.ts, the events from cues.ts.
import { sfxFiles, trackFile } from './assets'
import { MUSIC, SFX, isSfx, isTrack, type SfxId, type TrackId } from './registry'

export type Levels = {
  /** 0-1 */
  music: number
  /** 0-1 */
  sfx: number
  muted: boolean
  /** Pause everything while the tab is hidden. */
  focusedOnly: boolean
}

export const DEFAULT_LEVELS: Levels = { music: 0.4, sfx: 0.7, muted: false, focusedOnly: true }

export type EngineDeps = {
  /** A new context, or null where there is none. */
  createContext(): AudioContext | null
  fetchBuffer(url: string): Promise<ArrayBuffer>
  random(): number
}

const defaultDeps: EngineDeps = {
  createContext: () => (typeof AudioContext === 'undefined' ? null : new AudioContext()),
  fetchBuffer: async url => {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`${url}: ${res.status}`)
    return res.arrayBuffer()
  },
  random: Math.random,
}

export const CROSSFADE_S = 1
/** The slider's curve, so its range is heard evenly. */
export const gainOf = (v: number) => v * v
// A gain change settles in about 3 time constants
const TAU = 0.02
const GESTURES = ['pointerdown', 'keydown', 'touchend'] as const

type Voice = { src: AudioBufferSourceNode; gain: GainNode }
type Playing = { id: TrackId; src: AudioBufferSourceNode; gain: GainNode }

export type PlayOptions = { volume?: number; rate?: number }

export class AudioEngine {
  #deps: EngineDeps
  #ctx: AudioContext | null = null
  #master!: GainNode
  #musicBus!: GainNode
  #duck!: GainNode
  #sfxBus!: GainNode
  #levels: Levels = DEFAULT_LEVELS
  #buffers = new Map<string, Promise<AudioBuffer | null>>()
  #voices = new Map<SfxId, Voice[]>()
  #music: Playing | null = null
  #wanted: TrackId | null = null
  #token = 0
  #hidden = false
  #detach: (() => void) | null = null

  constructor(deps: Partial<EngineDeps> = {}) {
    this.#deps = { ...defaultDeps, ...deps }
  }

  /** True once a gesture woke the context. */
  get unlocked(): boolean {
    return this.#ctx !== null
  }

  /** Listens for the first gesture and for the tab hiding; the returned function stops listening. */
  attach(doc: Document = document): () => void {
    this.#detach?.()
    const wake = () => this.unlock()
    const visibility = () => {
      this.#hidden = doc.visibilityState === 'hidden'
      this.#sync()
    }
    for (const g of GESTURES) doc.addEventListener(g, wake, { passive: true })
    doc.addEventListener('visibilitychange', visibility)
    this.#hidden = doc.visibilityState === 'hidden'
    const off = () => {
      for (const g of GESTURES) doc.removeEventListener(g, wake)
      doc.removeEventListener('visibilitychange', visibility)
      if (this.#detach === off) this.#detach = null
    }
    this.#detach = off
    return off
  }

  /** Makes and resumes the context. Call it from a user gesture; it does nothing twice. */
  unlock(): void {
    if (this.#ctx) {
      this.#sync()
      return
    }
    const ctx = this.#deps.createContext()
    if (!ctx) return
    this.#ctx = ctx
    this.#master = ctx.createGain()
    this.#duck = ctx.createGain()
    this.#musicBus = ctx.createGain()
    this.#sfxBus = ctx.createGain()
    this.#musicBus.connect(this.#duck)
    this.#duck.connect(this.#master)
    this.#sfxBus.connect(this.#master)
    this.#master.connect(ctx.destination)
    this.#applyLevels(true)
    this.#sync()
    if (this.#wanted) void this.#startMusic(this.#wanted)
  }

  configure(levels: Levels): void {
    this.#levels = levels
    this.#applyLevels(false)
    this.#sync()
  }

  /** Starts loading the files of these sounds, so the first play isn't late. */
  preload(ids: readonly SfxId[], tracks: readonly TrackId[] = []): void {
    for (const id of ids) for (const f of sfxFiles(id)) void this.#buffer(f.url)
    for (const t of tracks) {
      const f = trackFile(t)
      if (f) void this.#buffer(f.url)
    }
  }

  /** One sound effect now. An unknown id, a missing file or a locked context is silence, never an error. */
  play(id: SfxId, opts: PlayOptions = {}): void {
    const ctx = this.#ctx
    const def = isSfx(id) ? SFX[id] : null
    if (!ctx || !def) return
    const files = sfxFiles(id)
    if (!files.length) return
    const file = files[Math.floor(this.#deps.random() * files.length)]
    void this.#buffer(file.url).then(buf => {
      if (!buf || this.#ctx !== ctx) return
      const r = () => this.#deps.random() * 2 - 1
      const src = ctx.createBufferSource()
      const gain = ctx.createGain()
      src.buffer = buf
      src.playbackRate.value = (opts.rate ?? 1) * (1 + r() * def.pitch)
      gain.gain.value = (opts.volume ?? 1) * def.volume * (1 - this.#deps.random() * def.vary)
      src.connect(gain)
      gain.connect(this.#sfxBus)
      const voices = this.#voices.get(id) ?? []
      while (voices.length >= def.maxVoices) this.#cut(voices.shift())
      const voice = { src, gain }
      voices.push(voice)
      this.#voices.set(id, voices)
      src.onended = () => {
        const i = voices.indexOf(voice)
        if (i >= 0) voices.splice(i, 1)
        src.disconnect()
        gain.disconnect()
      }
      src.start()
      if (def.duck) this.#dip(def.duck.to, def.duck.ms)
    })
  }

  /** Cross-fades to this track (null: fades the music out). The same track again does nothing. */
  playMusic(id: TrackId | null): void {
    if (id !== null && !isTrack(id)) return
    this.#wanted = id
    if (!this.#ctx) return
    if (id === null) {
      this.#token++
      this.#stopMusic()
      return
    }
    if (this.#music?.id === id) return
    void this.#startMusic(id)
  }

  /** Cuts every voice of one sound effect now. */
  stop(id: SfxId): void {
    for (const v of (this.#voices.get(id) ?? []).splice(0)) this.#cut(v)
  }

  /** Stops the music and every effect now. */
  stopAll(): void {
    this.#wanted = null
    this.#token++
    this.#stopMusic()
    for (const voices of this.#voices.values()) for (const v of voices.splice(0)) this.#cut(v)
  }

  /** Stops everything and gives the context back. The engine can be unlocked again. */
  dispose(): void {
    this.#detach?.()
    this.stopAll()
    const ctx = this.#ctx
    this.#ctx = null
    this.#buffers.clear()
    void ctx?.close().catch(() => undefined)
  }

  #buffer(url: string): Promise<AudioBuffer | null> {
    const ctx = this.#ctx
    // Nothing to decode with before the first gesture: not cached, so the same file loads once it is unlocked
    if (!ctx) return Promise.resolve(null)
    let p = this.#buffers.get(url)
    if (!p) {
      p = this.#deps
        .fetchBuffer(url)
        .then(data => ctx.decodeAudioData(data))
        .catch(() => null)
      this.#buffers.set(url, p)
    }
    return p
  }

  async #startMusic(id: TrackId): Promise<void> {
    const ctx = this.#ctx
    const file = trackFile(id)
    if (!ctx || !file) return
    const token = ++this.#token
    const buf = await this.#buffer(file.url)
    if (!buf || token !== this.#token || this.#ctx !== ctx) return
    this.#stopMusic()
    const src = ctx.createBufferSource()
    const gain = ctx.createGain()
    src.buffer = buf
    src.loop = MUSIC[id].loop
    const now = ctx.currentTime
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(MUSIC[id].volume, now + CROSSFADE_S)
    src.connect(gain)
    gain.connect(this.#musicBus)
    src.start()
    const playing = { id, src, gain }
    src.onended = () => {
      if (this.#music === playing) this.#music = null
    }
    this.#music = playing
  }

  /** The playing track fades out over the cross-fade and goes. */
  #stopMusic(): void {
    const ctx = this.#ctx
    const m = this.#music
    this.#music = null
    if (!ctx || !m) return
    const now = ctx.currentTime
    m.gain.gain.cancelScheduledValues(now)
    m.gain.gain.setValueAtTime(m.gain.gain.value, now)
    m.gain.gain.linearRampToValueAtTime(0, now + CROSSFADE_S)
    m.src.onended = null
    m.src.stop(now + CROSSFADE_S)
  }

  #cut(v: Voice | undefined): void {
    if (!v) return
    v.src.onended = null
    try {
      v.src.stop()
    } catch {
      // Already ended
    }
    v.src.disconnect()
    v.gain.disconnect()
  }

  #dip(to: number, ms: number): void {
    const ctx = this.#ctx
    if (!ctx) return
    const g = this.#duck.gain
    const now = ctx.currentTime
    g.cancelScheduledValues(now)
    g.setTargetAtTime(to, now, TAU)
    g.setTargetAtTime(1, now + ms / 1000, TAU * 5)
  }

  #applyLevels(initial: boolean): void {
    if (!this.#ctx) return
    const now = this.#ctx.currentTime
    const set = (g: GainNode, v: number) => (initial ? void (g.gain.value = v) : void g.gain.setTargetAtTime(v, now, TAU))
    set(this.#master, this.#levels.muted ? 0 : 1)
    set(this.#musicBus, gainOf(this.#levels.music))
    set(this.#sfxBus, gainOf(this.#levels.sfx))
  }

  /** The context runs unless the tab is hidden and the player asked for that. */
  #sync(): void {
    const ctx = this.#ctx
    if (!ctx) return
    const pause = this.#hidden && this.#levels.focusedOnly
    if (pause && ctx.state === 'running') void ctx.suspend().catch(() => undefined)
    else if (!pause && ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
  }
}
