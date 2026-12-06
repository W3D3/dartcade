#!/usr/bin/env node
// Writes the placeholder sounds of Dungeons & Darts as 16-bit mono WAVs into
// backend/frontend/src/lib/assets/dungeon/audio/{sfx,music}/. Everything is synthesized here from sine, square and
// noise with a seeded generator, so the files are ours (CC0 by construction) and the same on every run. The ids
// are the registry's (backend/frontend/src/lib/dungeon/audio/registry.ts); registry.test.ts fails for an id
// without a file. Run: node scripts/gen-dungeon-audio.mjs   (rewrites every file; replace a placeholder by
// dropping a real `<id>.ogg` next to it, see the README there).
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '../backend/frontend/src/lib/assets/dungeon/audio')
const SR = 12000
const TAU = Math.PI * 2

// --- generator and buffers -------------------------------------------------------------------------------------
function rng(name) {
  let h = 2166136261
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => {
    h = (h + 0x6d2b79f5) | 0
    let t = Math.imul(h ^ (h >>> 15), 1 | h)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const buf = secs => new Float32Array(Math.round(secs * SR))
const mixInto = (out, src, at = 0, gain = 1) => {
  const o = Math.round(at * SR)
  for (let i = 0; i < src.length && o + i < out.length; i++) out[o + i] += src[i] * gain
  return out
}
const mix = (secs, parts) => parts.reduce((out, [src, at, gain]) => mixInto(out, src, at, gain), buf(secs))

// A wave sliding from f0 to f1 Hz, with an exponential decay (`decay` seconds to 1/e) and a short attack.
function osc(type, f0, f1, secs, { decay = secs / 3, attack = 0.004, amp = 1, vibrato = 0 } = {}) {
  const out = buf(secs)
  let phase = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / SR
    const f = f0 * Math.pow(f1 / f0, t / secs) * (1 + vibrato * Math.sin(TAU * 7 * t))
    phase += (TAU * f) / SR
    const w =
      type === 'sine'
        ? Math.sin(phase)
        : type === 'square'
          ? Math.sign(Math.sin(phase)) * 0.6
          : type === 'saw'
            ? ((phase / TAU) % 1) * 2 - 1
            : 2 * Math.abs(((phase / TAU) % 1) * 2 - 1) - 1
    out[i] = w * Math.min(1, t / attack) * Math.exp(-t / decay) * amp
  }
  return out
}
// White noise through a one-pole low-pass (`lp` Hz) and optionally a high-pass (`hp` Hz).
function noise(r, secs, { lp = 6000, hp = 0, decay = secs / 3, attack = 0.002, amp = 1 } = {}) {
  const out = buf(secs)
  const a = 1 - Math.exp((-TAU * lp) / SR)
  const b = 1 - Math.exp((-TAU * hp) / SR)
  let y = 0
  let z = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / SR
    y += a * (r() * 2 - 1 - y)
    z += b * (y - z) // the low part under `hp`, taken off
    out[i] = (hp ? y - z : y) * Math.min(1, t / attack) * Math.exp(-t / decay) * amp
  }
  return out
}
const tremolo = (src, hz, depth) => src.map((v, i) => v * (1 - depth + depth * (0.5 + 0.5 * Math.sin((TAU * hz * i) / SR))))
const swell = (src, secs) => src.map((v, i) => v * Math.min(1, i / SR / secs))
const NOTE = n => 440 * Math.pow(2, (n - 69) / 12)

// --- sound effects: id -> recipe(r, v) where v is the variation number (0 for the main file) ----------------------
const j = (r, f = 0.06) => 1 + (r() * 2 - 1) * f // a little random detune
const arp = (r, notes, wave, step, len, amp = 0.6) =>
  mix(
    step * notes.length + len,
    notes.map((n, i) => [osc(wave, NOTE(n), NOTE(n), len, { decay: len / 3 }), i * step, amp]),
  )
const sfx = {
  'ui.click': r =>
    mix(0.08, [
      [osc('sine', 1400, 900, 0.06, { decay: 0.02 }), 0, 0.8],
      [noise(r, 0.02, { hp: 2000 }), 0, 0.2],
    ]),
  'ui.hover': r => osc('sine', 900, 1000, 0.04, { decay: 0.015, amp: 0.4 }),
  'ui.toggle': r =>
    mix(0.16, [
      [osc('sine', 600, 600, 0.06, { decay: 0.02 }), 0, 0.7],
      [osc('sine', 900, 900, 0.08, { decay: 0.03 }), 0.06, 0.7],
    ]),
  'ui.open': r => osc('sine', 400, 800, 0.12, { decay: 0.05, amp: 0.7 }),
  'ui.close': r => osc('sine', 800, 400, 0.12, { decay: 0.05, amp: 0.7 }),

  'dart.single': (r, v) =>
    mix(0.2, [
      [osc('sine', 200 * j(r), 80, 0.16, { decay: 0.04 }), 0, 0.9],
      [noise(r, 0.05, { lp: 2500 }), 0, 0.4],
    ]),
  'dart.double': (r, v) =>
    mix(0.3, [
      [osc('sine', 220 * j(r), 90, 0.16, { decay: 0.04 }), 0, 0.8],
      [osc('square', 1500 * j(r), 1500, 0.2, { decay: 0.06 }), 0.01, 0.25],
      [noise(r, 0.05, { lp: 3000 }), 0, 0.3],
    ]),
  'dart.treble': (r, v) =>
    mix(0.35, [
      [osc('sine', 240 * j(r), 90, 0.16, { decay: 0.04 }), 0, 0.8],
      [osc('square', 1800 * j(r), 1800, 0.2, { decay: 0.07 }), 0.01, 0.25],
      [osc('square', 2400, 2400, 0.2, { decay: 0.07 }), 0.05, 0.2],
    ]),
  'dart.bull': (r, v) =>
    mix(0.6, [
      [osc('sine', 200, 80, 0.16, { decay: 0.04 }), 0, 0.7],
      [osc('sine', 880, 880, 0.5, { decay: 0.15 }), 0.02, 0.5],
      [osc('sine', 1320, 1320, 0.5, { decay: 0.12 }), 0.02, 0.3],
    ]),
  'dart.miss': (r, v) => noise(r, 0.14, { lp: 700 + 300 * r(), decay: 0.05, amp: 0.8 }),
  'dart.outside': (r, v) => osc('sine', 110, 60, 0.18, { decay: 0.06 }),

  'pop.tick': (r, v) => osc('sine', 1000 * j(r, 0.1), 1000, 0.05, { decay: 0.015, amp: 0.8 }),
  'pop.thunk': r =>
    mix(0.22, [
      [osc('sine', 140, 55, 0.2, { decay: 0.06 }), 0, 0.9],
      [noise(r, 0.06, { lp: 1200 }), 0, 0.4],
    ]),
  'pop.chime': r => arp(r, [81, 84, 88], 'sine', 0.07, 0.3),

  'hit.weak': r =>
    mix(0.3, [
      [osc('saw', 400, 1200, 0.1, { decay: 0.04 }), 0, 0.5],
      [osc('sine', 1800, 1800, 0.3, { decay: 0.08 }), 0.03, 0.5],
    ]),
  'hit.resist': r =>
    mix(0.2, [
      [osc('square', 180, 120, 0.15, { decay: 0.04 }), 0, 0.6],
      [noise(r, 0.1, { lp: 500, decay: 0.03 }), 0, 0.6],
    ]),
  'hit.immune': r =>
    mix(0.3, [
      [osc('square', 900, 900, 0.1, { decay: 0.025 }), 0, 0.4],
      [osc('square', 640, 640, 0.15, { decay: 0.04 }), 0.07, 0.4],
    ]),
  kill: r =>
    mix(0.5, [
      [noise(r, 0.3, { lp: 3000, decay: 0.08 }), 0, 0.6],
      [osc('sine', 500, 80, 0.4, { decay: 0.12 }), 0, 0.8],
    ]),
  telegraph: r => swell(osc('sine', 150, 320, 0.3, { decay: 0.5, amp: 0.8 }), 0.12),

  'fx.hit': (r, v) =>
    mix(0.16, [
      [noise(r, 0.08, { lp: 3000, decay: 0.03 }), 0, 0.7],
      [osc('sine', 220 * j(r), 100, 0.12, { decay: 0.04 }), 0, 0.8],
    ]),
  'fx.crit': r =>
    mix(0.5, [
      [noise(r, 0.12, { lp: 4000, decay: 0.04 }), 0, 0.8],
      [osc('sine', 180, 60, 0.3, { decay: 0.08 }), 0, 1],
      [arp(r, [88, 95], 'sine', 0.05, 0.3), 0.04, 0.4],
    ]),
  'fx.chill': r =>
    mix(0.6, [
      [tremolo(osc('sine', 2000, 2000, 0.6, { decay: 0.25 }), 14, 0.5), 0, 0.4],
      [tremolo(osc('sine', 3100, 3100, 0.5, { decay: 0.2 }), 11, 0.5), 0.03, 0.3],
    ]),
  'fx.burn': r => mix(0.5, [[swell(noise(r, 0.5, { lp: 2500, hp: 300, decay: 0.3 }), 0.05), 0, 0.8]]),
  'fx.scorch': r => mix(0.25, [[noise(r, 0.25, { lp: 3500, hp: 500, decay: 0.08 }), 0, 0.6]]),
  'fx.block': r =>
    mix(0.3, [
      [osc('sine', 700, 700, 0.25, { decay: 0.07 }), 0, 0.6],
      [osc('square', 1130, 1130, 0.15, { decay: 0.04 }), 0, 0.3],
      [noise(r, 0.03, { hp: 2000 }), 0, 0.3],
    ]),
  'fx.slash': (r, v) => noise(r, 0.2, { lp: 500 + 5000 * (1 - v * 0.3), hp: 1500, decay: 0.07, amp: 0.9 }),
  'fx.goo': r =>
    mix(0.3, [
      [noise(r, 0.25, { lp: 700, decay: 0.08 }), 0, 0.6],
      [osc('sine', 160, 90, 0.25, { decay: 0.1, vibrato: 0.2 }), 0, 0.7],
    ]),
  'fx.drain': r => osc('sine', 900, 280, 0.45, { decay: 0.2, vibrato: 0.04, amp: 0.7 }),
  'fx.shield': r =>
    mix(0.5, [
      [osc('sine', 500, 900, 0.4, { decay: 0.2 }), 0, 0.5],
      [osc('sine', 750, 1350, 0.4, { decay: 0.2 }), 0, 0.3],
    ]),
  'fx.cleave': r =>
    mix(0.4, [
      [noise(r, 0.18, { lp: 4500, hp: 1500, decay: 0.06 }), 0, 0.8],
      [noise(r, 0.18, { lp: 4500, hp: 1500, decay: 0.06 }), 0.12, 0.8],
      [osc('sine', 120, 60, 0.3, { decay: 0.08 }), 0.1, 0.7],
    ]),
  'fx.charge': r => tremolo(swell(osc('saw', 100, 600, 0.9, { decay: 2, amp: 0.5 }), 0.5), 10, 0.5),
  'fx.shockwave': r =>
    mix(0.9, [
      [osc('sine', 70, 28, 0.9, { decay: 0.3 }), 0, 1],
      [noise(r, 0.7, { lp: 300, decay: 0.22 }), 0, 0.9],
    ]),
  'fx.jab': r =>
    mix(0.15, [
      [noise(r, 0.1, { lp: 5000, hp: 2000, decay: 0.03 }), 0, 0.8],
      [osc('sine', 300, 150, 0.08, { decay: 0.03 }), 0, 0.5],
    ]),
  'fx.stone': r =>
    mix(0.4, [
      [noise(r, 0.35, { lp: 800, decay: 0.12 }), 0, 0.7],
      [osc('sine', 120, 90, 0.35, { decay: 0.1 }), 0, 0.7],
    ]),
  'fx.bones': r =>
    mix(
      0.4,
      [0, 0.07, 0.13, 0.22, 0.28].map(at => [noise(r, 0.04, { lp: 4000, hp: 1500, decay: 0.01 }), at, 0.7]),
    ),

  heal: r => arp(r, [72, 76, 79], 'sine', 0.1, 0.3),
  'artifact.common': r =>
    mix(0.45, [
      [osc('sine', 1400, 1400, 0.4, { decay: 0.12 }), 0, 0.5],
      [tremolo(osc('sine', 2100, 2100, 0.4, { decay: 0.1 }), 16, 0.5), 0.02, 0.2],
    ]),
  'artifact.rare': r => arp(r, [84, 91], 'sine', 0.12, 0.4, 0.5),
  'artifact.legendary': r =>
    mix(1.1, [
      [arp(r, [79, 84, 88, 91], 'sine', 0.13, 0.5, 0.5), 0, 1],
      [tremolo(osc('sine', 3000, 3000, 0.9, { decay: 0.4 }), 18, 0.6), 0.3, 0.25],
    ]),
  coin: (r, v) => arp(r, [83, 88], 'square', 0.07, 0.15, 0.35),
  'treasure.pick': r =>
    mix(0.5, [
      [arp(r, [83, 88], 'square', 0.06, 0.12, 0.3), 0, 1],
      [osc('sine', 1400, 1400, 0.4, { decay: 0.1 }), 0.1, 0.4],
    ]),
  'shop.buy': r => arp(r, [76, 83, 88], 'square', 0.06, 0.12, 0.3),
  'shop.deny': r => osc('square', 190, 120, 0.22, { decay: 0.1, amp: 0.5 }),
  'item.place': r =>
    mix(0.2, [
      [osc('sine', 160, 80, 0.15, { decay: 0.04 }), 0, 0.8],
      [osc('sine', 1100, 1100, 0.06, { decay: 0.02 }), 0.04, 0.4],
    ]),
  'vote.cast': r =>
    mix(0.18, [
      [osc('sine', 700, 700, 0.06, { decay: 0.02 }), 0, 0.6],
      [osc('sine', 500, 500, 0.08, { decay: 0.03 }), 0.05, 0.6],
    ]),
  'room.enter': r =>
    mix(0.5, [
      [osc('sine', 100, 50, 0.4, { decay: 0.1 }), 0, 0.9],
      [noise(r, 0.3, { lp: 400, decay: 0.1 }), 0, 0.6],
    ]),
  'floor.change': r =>
    mix(0.9, [
      [osc('saw', 200, 800, 0.7, { decay: 0.4, amp: 0.3 }), 0, 1],
      [arp(r, [60, 67, 72], 'sine', 0.1, 0.5), 0.3, 0.5],
    ]),
  'clock.move': r =>
    mix(0.2, [
      [osc('square', 520, 480, 0.05, { decay: 0.015, amp: 0.5 }), 0, 0.8],
      [osc('sine', 330, 300, 0.12, { decay: 0.04 }), 0.05, 0.6],
    ]),
  'clock.tick': r =>
    mix(0.1, [
      [osc('square', 1900, 1900, 0.03, { decay: 0.008 }), 0, 0.5],
      [osc('sine', 1300, 1300, 0.06, { decay: 0.02 }), 0, 0.6],
    ]),
  'clock.stun': r =>
    mix(0.8, [
      [osc('saw', 700, 90, 0.7, { decay: 0.25, amp: 0.4 }), 0, 0.8],
      [osc('sine', 1900, 1900, 0.04, { decay: 0.01 }), 0, 0.5],
      [osc('sine', 150, 70, 0.4, { decay: 0.15 }), 0.35, 0.6],
    ]),
  rest: r =>
    swell(
      mix(1.2, [
        [osc('sine', 330, 330, 1.2, { decay: 0.5 }), 0, 0.5],
        [osc('sine', 415, 415, 1.2, { decay: 0.5 }), 0, 0.4],
      ]),
      0.2,
    ),
  'event.choose': r => osc('sine', 660, 660, 0.35, { decay: 0.1, amp: 0.7 }),
  'hero.down': r =>
    mix(0.7, [
      [osc('sine', 400, 60, 0.6, { decay: 0.2 }), 0, 0.9],
      [noise(r, 0.2, { lp: 900, decay: 0.07 }), 0, 0.5],
    ]),
  'boss.intro': r =>
    mix(1.8, [
      [swell(osc('saw', 55, 55, 1.8, { decay: 1.2, amp: 0.4 }), 0.6), 0, 1],
      [osc('sine', 82, 82, 1.8, { decay: 1, vibrato: 0.01 }), 0, 0.6],
      [osc('sine', 80, 30, 0.8, { decay: 0.25 }), 1, 1],
      [noise(r, 0.6, { lp: 300, decay: 0.2 }), 1, 0.9],
    ]),
  'run.win': r =>
    mix(1.4, [
      [arp(r, [60, 64, 67, 72], 'square', 0.18, 0.5, 0.3), 0, 1],
      [osc('sine', NOTE(72), NOTE(72), 0.7, { decay: 0.5 }), 0.54, 0.4],
    ]),
  'run.lose': r =>
    mix(1.5, [
      [arp(r, [67, 63, 60, 55], 'sine', 0.3, 0.6, 0.5), 0, 1],
      [osc('sine', 55, 40, 0.8, { decay: 0.5 }), 0.9, 0.5],
    ]),
}
// A second take of these, so a repeat doesn't sound identical (`<id>-2.wav`)
const VARIANTS = ['dart.single', 'dart.double', 'dart.treble', 'dart.miss', 'pop.tick', 'fx.hit', 'fx.slash', 'coin']

// --- music: a loop of LOOP seconds made of a chord pad, a bass and a pattern, wrapped so it repeats cleanly -------
const LOOP = 4
const track = (name, { chords, bass = 0, pad = 0.3, lead = null, drums = null, tempo = 120, wave = 'sine' }) => {
  const r = rng(name)
  const out = buf(LOOP)
  const beat = 60 / tempo
  const bar = beat * 4
  const wrap = (src, at, gain) => {
    const o = Math.round(at * SR)
    for (let i = 0; i < src.length; i++) out[(o + i) % out.length] += src[i] * gain
  }
  chords.forEach((chord, ci) => {
    const at = ci * (LOOP / chords.length)
    for (const n of chord)
      wrap(swell(osc('sine', NOTE(n), NOTE(n), LOOP / chords.length + 0.5, { decay: 1.5, attack: 0.3, amp: 1 }), 0.25), at, pad)
    if (bass) wrap(osc('sine', NOTE(chord[0] - 12), NOTE(chord[0] - 12), 0.5, { decay: 0.2 }), at, bass)
  })
  if (lead)
    for (let i = 0; i < lead.steps; i++) {
      const c = chords[Math.floor((i / lead.steps) * chords.length)]
      const n = c[Math.floor(r() * c.length)] + 12 * (r() < 0.3 ? 1 : 0)
      if (r() < lead.density) wrap(osc(wave, NOTE(n), NOTE(n), 0.3, { decay: 0.1 }), (i * LOOP) / lead.steps, lead.amp)
    }
  if (drums) {
    for (let b = 0; b < LOOP / beat; b++) {
      const at = b * beat
      if (b % 2 === 0) wrap(osc('sine', 120, 45, 0.2, { decay: 0.06 }), at, drums.kick)
      else if (drums.snare) wrap(noise(r, 0.12, { lp: 4000, hp: 800, decay: 0.04 }), at, drums.snare)
      if (drums.hat) wrap(noise(r, 0.03, { lp: 7000, hp: 4000, decay: 0.01 }), at + beat / 2, drums.hat)
    }
  }
  return out
}
// A note a tone each from the chord's root, seconds for a stinger
const stinger = (secs, notes, wave, step, amp = 0.5) =>
  mix(
    secs,
    notes.map((n, i) => [osc(wave, NOTE(n), NOTE(n), secs - i * step, { decay: 0.5, attack: 0.02 }), i * step, amp]),
  )

const Am = [57, 60, 64]
const F = [53, 57, 60]
const C = [60, 64, 67]
const G = [55, 59, 62]
const Dm = [50, 53, 57]
const E = [52, 56, 59]
const music = {
  menu: () => track('menu', { chords: [Am, F, C, G], pad: 0.18, lead: { steps: 8, density: 0.5, amp: 0.1 } }),
  map: () => track('map', { chords: [C, G, Am, F], pad: 0.16, bass: 0.2, lead: { steps: 8, density: 0.6, amp: 0.1 }, wave: 'sine' }),
  battle: () =>
    track('battle', {
      chords: [Am, Am, F, E],
      pad: 0.12,
      bass: 0.35,
      tempo: 120,
      drums: { kick: 0.5, snare: 0.18, hat: 0.07 },
      lead: { steps: 16, density: 0.4, amp: 0.07 },
      wave: 'square',
    }),
  elite: () =>
    track('elite', {
      chords: [Dm, Dm, Am, E],
      pad: 0.12,
      bass: 0.4,
      tempo: 140,
      drums: { kick: 0.55, snare: 0.22, hat: 0.1 },
      lead: { steps: 16, density: 0.5, amp: 0.08 },
      wave: 'square',
    }),
  boss: () =>
    track('boss', {
      chords: [Dm, [49, 53, 56], Dm, E],
      pad: 0.16,
      bass: 0.5,
      tempo: 150,
      drums: { kick: 0.65, snare: 0.28, hat: 0.1 },
      lead: { steps: 16, density: 0.6, amp: 0.09 },
      wave: 'saw',
    }),
  shop: () => track('shop', { chords: [C, Am, F, G], pad: 0.14, bass: 0.18, lead: { steps: 8, density: 0.8, amp: 0.12 }, wave: 'sine' }),
  calm: () => track('calm', { chords: [F, C, Dm, C], pad: 0.22, lead: { steps: 4, density: 0.5, amp: 0.08 } }),
  victory: () => stinger(2.5, [60, 64, 67, 72, 76], 'square', 0.2, 0.25),
  defeat: () => stinger(2.5, [64, 60, 57, 52], 'sine', 0.4, 0.4),
}

// --- writing ----------------------------------------------------------------------------------------------------
function wav(samples, peak, fade) {
  let max = 0
  for (const v of samples) max = Math.max(max, Math.abs(v))
  const k = max > 0 ? peak / max : 1
  const n = samples.length
  const out = Buffer.alloc(44 + n * 2)
  out.write('RIFF', 0)
  out.writeUInt32LE(36 + n * 2, 4)
  out.write('WAVEfmt ', 8)
  out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20)
  out.writeUInt16LE(1, 22)
  out.writeUInt32LE(SR, 24)
  out.writeUInt32LE(SR * 2, 28)
  out.writeUInt16LE(2, 32)
  out.writeUInt16LE(16, 34)
  out.write('data', 36)
  out.writeUInt32LE(n * 2, 40)
  const edge = Math.round(0.003 * SR)
  for (let i = 0; i < n; i++) {
    const f = fade ? Math.min(1, i / edge, (n - 1 - i) / edge) : 1
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i] * k * f)) * 32767), 44 + i * 2)
  }
  return out
}
const put = (kind, name, samples, peak, fade) => {
  const file = join(OUT, kind, `${name}.wav`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, wav(samples, peak, fade))
}

for (const [id, recipe] of Object.entries(sfx)) {
  put('sfx', id, recipe(rng(id), 0), 0.9, true)
  if (VARIANTS.includes(id)) put('sfx', `${id}-2`, recipe(rng(`${id}-2`), 1), 0.9, true)
}
for (const [id, make] of Object.entries(music)) put('music', id, make(), 0.7, id === 'victory' || id === 'defeat')
console.log(`wrote ${Object.keys(sfx).length + VARIANTS.length} effects and ${Object.keys(music).length} tracks to ${OUT}`)
