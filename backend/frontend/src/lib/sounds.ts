// Short Web Audio tones; silent where there is no AudioContext.

let shared: AudioContext | null = null

/** The page's one AudioContext (tones and the caller), made on first use; null where there is none. */
export function audioContext(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null
  shared ??= new AudioContext()
  // Browsers start it suspended until the page has been interacted with
  if (shared.state === 'suspended') void shared.resume().catch(() => undefined)
  return shared
}

/** Every effect peaks here at full volume (dBFS): the packs and beeps are matched to it, with
 *  headroom so a few overlapping effects can't clip. */
export const TARGET_DB = -12
const TARGET = 10 ** (TARGET_DB / 20)
/** The effects' share of their volume while the caller speaks. */
export const DUCKED = 0.3
// The duck's time constant: it settles in about 3τ, 75 ms
const DUCK_TAU_S = 0.025

/** The gain for the effects volume setting (0–1): a curve, so the slider's range is heard evenly. */
export const effectsGain = (v: number) => v * v

let bus: GainNode | null = null
/** Where every sound effect plays into: one node, ducked while the caller speaks. */
export function effectsBus(ctx: AudioContext): GainNode {
  if (!bus) {
    bus = ctx.createGain()
    bus.connect(ctx.destination)
  }
  return bus
}

/** Ducks the effects from `from` until `until` (the context's time), ramping down and back up. */
export function duckEffects(from: number, until: number): void {
  if (!shared) return
  const g = effectsBus(shared).gain
  const start = Math.max(from, shared.currentTime)
  g.cancelScheduledValues(start)
  g.setTargetAtTime(DUCKED, start, DUCK_TAU_S)
  g.setTargetAtTime(1, Math.max(until, start), DUCK_TAU_S)
}

/** Brings the effects back up now (a call cut off). */
export function unduckEffects(): void {
  if (!shared || !bus) return
  const now = shared.currentTime
  bus.gain.cancelScheduledValues(now)
  bus.gain.setTargetAtTime(1, now, DUCK_TAU_S)
}

/** True while the page's AudioContext exists and is still suspended; never creates or resumes it. */
export const audioAsleep = (): boolean => shared?.state === 'suspended'

/** The beeps, each at `TARGET_DB`: a beep's tones are full-scale waves, so its gain is its peak. */
export function createSounds(volume: () => number) {
  function tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
    glide(freq, freq, dur, type, vol, delay)
  }
  /** A tone sliding from `from` to `to` Hz; `delay` seconds from now. */
  function glide(from: number, to: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
    const gainValue = vol * effectsGain(volume())
    if (gainValue <= 0) return
    const ctx = audioContext()
    if (!ctx) return
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(effectsBus(ctx))
    osc.type = type
    const start = ctx.currentTime + delay
    osc.frequency.setValueAtTime(from, start)
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, start + dur)
    gain.gain.setValueAtTime(gainValue, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur)
    osc.start(start)
    osc.stop(start + dur)
  }

  const horn = () => [392, 494].forEach(f => tone(f, 0.55, 'sawtooth', TARGET / 4))

  return {
    hit: () => tone(880, 0.12, 'sine', TARGET),
    /** A treble: the hit's ping, then a higher one. */
    treble: () => [880, 1320].forEach((f, i) => tone(f, 0.1, 'sine', TARGET, i * 0.07)),
    miss: () => tone(200, 0.18, 'sawtooth', TARGET),
    /** The turn passing: a rising four-note arpeggio, longer and brighter than any dart sound, so it
     *  can be told apart when the turn is yours in an online game. */
    switchPlayer: () => [587, 784, 988, 1175].forEach((f, i) => tone(f, i === 3 ? 0.5 : 0.14, 'triangle', TARGET, i * 0.1)),
    bust: () => tone(150, 0.35, 'square', TARGET),
    /** The ball knocking into a rail, bumper or ball. */
    knock: () => tone(1400, 0.035, 'triangle', TARGET),
    /** The ball dropping into the cup: a falling plop. */
    cup: () => glide(700, 180, 0.22, 'sine', TARGET),
    /** A wire cut: a crisp snip, then a small rising chime. */
    cut: () => {
      glide(3200, 900, 0.04, 'square', TARGET / 2)
      ;[1319, 1760, 2349].forEach((f, i) => tone(f, i === 2 ? 0.3 : 0.1, 'sine', TARGET / 2, 0.06 + i * 0.07))
    },
    /** The countdown's beep, once a second; higher in the last five. */
    beep: (urgent: boolean) => tone(urgent ? 1760 : 1175, 0.07, 'square', TARGET / 3),
    /** The bomb going off: a low thump under a burst of noise that closes down. */
    boom: () => {
      glide(110, 35, 0.6, 'sine', TARGET)
      const gainValue = TARGET * effectsGain(volume())
      const ctx = audioContext()
      if (gainValue <= 0 || !ctx) return
      const len = Math.floor(ctx.sampleRate * 1.4)
      const buf = ctx.createBuffer(1, len, ctx.sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
      const src = ctx.createBufferSource()
      const lowpass = ctx.createBiquadFilter()
      const gain = ctx.createGain()
      src.buffer = buf
      lowpass.type = 'lowpass'
      lowpass.frequency.setValueAtTime(5000, ctx.currentTime)
      lowpass.frequency.exponentialRampToValueAtTime(120, ctx.currentTime + 1.3)
      gain.gain.setValueAtTime(gainValue, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.4)
      src.connect(lowpass).connect(gain).connect(effectsBus(ctx))
      src.start()
    },
    /** The ball won: a short, firm tackle thud. */
    ball: () => {
      glide(260, 110, 0.12, 'triangle', TARGET)
      tone(660, 0.1, 'sine', TARGET / 2, 0.08)
    },
    /** A goal: an air horn, two close notes held, over a rising cheer. */
    goal: () => {
      horn()
      ;[784, 988, 1175].forEach((f, i) => tone(f, 0.2, 'triangle', TARGET / 3, 0.35 + i * 0.1))
    },
    /** The final whistle: three blasts, the last one long, after the goal's horn. */
    whistle: () => {
      horn()
      ;[0.6, 0.85, 1.1].forEach((at, i) => glide(2900, 2700, i === 2 ? 0.7 : 0.18, 'sine', TARGET / 2, at))
    },
    /** A leg won: a quick rising major triad, the top note held. */
    legWin: () => [523, 659, 784].forEach((f, i) => tone(f, i === 2 ? 0.45 : 0.12, 'triangle', TARGET, i * 0.09)),
    /** The match won: a fanfare up to the octave, then the chord rung out. */
    matchWin: () => {
      ;[392, 523, 659, 784].forEach((f, i) => tone(f, 0.14, 'triangle', TARGET, i * 0.11))
      for (const f of [523, 659, 784, 1047]) tone(f, 1.1, 'triangle', TARGET / 4, 0.48)
    },
  }
}
