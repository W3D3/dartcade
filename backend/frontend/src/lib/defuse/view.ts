// Bomb Defusal's words for the screens: the rules line and the header (Defuse-Solo, Defuse-Coop).
import type { DefuseGame } from '$lib/api/game-ws'
import { derived, get, type Readable } from 'svelte/store'
import {
  DIFFICULTIES,
  PRESET_TIME_FLAGS,
  PRESETS,
  WIRE_COLOURS,
  dealable,
  resolvePresetTime,
  specOf,
  wireScore,
  type BombSpec,
  type Difficulty,
  type Preset,
  type SpecWire,
  type WireColour,
} from '$shared/defuse'
import type { BullValue } from '$shared/checkout'
import { numberFlag } from '../flags.js'
import { fmtClock } from '../missions/view.js'

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Easy',
  normal: 'Normal',
  medium: 'Medium',
  hard: 'Hard',
  extreme: 'Extreme',
  custom: 'Custom',
}

/** A Custom bomb's average total score, to set against the presets' budgets: a fixed number's own score,
 *  a colour's average over the numbers it deals, a random wire's average over its colours. */
export function expectedScore(spec: BombSpec, bull: BullValue): number {
  const average = (c: WireColour) => {
    const numbers = dealable(c, bull)
    return numbers.reduce((sum, n) => sum + (wireScore(n, bull)?.score ?? 0), 0) / numbers.length
  }
  const one = (w: SpecWire) =>
    typeof w === 'number'
      ? (wireScore(w, bull)?.score ?? 0)
      : w === 'random'
        ? spec.colours.reduce((s, c) => s + average(c), 0) / (spec.colours.length || 1)
        : average(w)
  return spec.wires.reduce<number>((sum, w) => sum + one(w), 0)
}

/** "Solo · Normal · 6 wires · 9:00", "Co-op · 3 players · Hard · 7 wires · 7:45" */
export const bombLine = (difficulty: Difficulty, wires: number, timeS: number, players: number): string =>
  [players > 1 ? `Co-op · ${players} players` : 'Solo', DIFFICULTY_LABEL[difficulty], `${wires} wires`, fmtClock(timeS * 1000)].join(' · ')

/** The presets in the order the setup lists them. */
export const PRESET_KEYS = DIFFICULTIES.filter((d): d is Preset => d !== 'custom')

/** The 3-dart average each preset is made for (games/defuse.bots.test.ts calibrates them against it). */
export const PRESET_AVERAGE: Record<Preset, number> = { easy: 30, normal: 40, medium: 50, hard: 60, extreme: 70 }

/** The setup's line for a preset: "3 grey, 3 blue · for an average of about 40 · 9:00". */
export function presetLine(preset: Preset, timeS: number): string {
  const wires = PRESETS[preset].wires
  const mix = WIRE_COLOURS.map(c => [c, wires.filter(w => w === c).length] as const)
    .filter(([, n]) => n > 0)
    .map(([c, n]) => `${n} ${c}`)
    .join(', ')
  return `${mix} · for an average of about ${PRESET_AVERAGE[preset]} · ${fmtClock(timeS * 1000)}`
}

const timeFlag = (p: Preset) => numberFlag(PRESET_TIME_FLAGS[p], PRESETS[p].timeS)

let times: Readable<Record<Preset, number>> | undefined

/** What the presets' times are now (the admin-tunable flags), for a game not started yet. Built on first use, so importing this file reads no flag. */
export const presetTimes = (): Readable<Record<Preset, number>> =>
  (times ??= derived(
    [timeFlag('easy'), timeFlag('normal'), timeFlag('medium'), timeFlag('hard'), timeFlag('extreme')],
    ([easy, normal, medium, hard, extreme]) => ({
      easy: resolvePresetTime('easy', easy),
      normal: resolvePresetTime('normal', normal),
      medium: resolvePresetTime('medium', medium),
      hard: resolvePresetTime('hard', hard),
      extreme: resolvePresetTime('extreme', extreme),
    }),
  ))

/** The rules line from a game's config; a stored one has its time, a lobby's reads the flags. */
export const defuseRules = (cfg: { difficulty: Difficulty; custom: BombSpec; presetTimeS?: number }, players: number): string => {
  const spec = specOf({
    ...cfg,
    presetTimeS: cfg.presetTimeS ?? (cfg.difficulty === 'custom' ? undefined : get(presetTimes())[cfg.difficulty]),
  })
  return bombLine(cfg.difficulty, spec.wires.length, spec.timeS, players)
}

/** The header line from a running game. */
export const defuseMeta = (g: DefuseGame): string => bombLine(g.cfg.difficulty, g.wires.length, g.cfg.timeS, g.order.length)

type Wire = DefuseGame['wires'][number]

/** What a wire of each colour takes to cut in one visit, as the legend and the lists name it: singles only,
 *  one big dart (a double, a treble or a bull), two. Not the presets' words: an Extreme bomb has grey wires. */
export const TIER_LABEL: Record<WireColour, string> = { grey: 'Singles', blue: '1 big dart', yellow: '2 big darts' }

/** Each colour's own shape around (cx, cy), so a tier reads without its colour: a circle, a square, a diamond. */
export function tierPath(colour: WireColour, cx: number, cy: number, r: number): string {
  if (colour === 'grey') return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
  const k = colour === 'blue' ? r * 0.88 : r * 1.2
  return colour === 'blue'
    ? `M${cx - k} ${cy - k}h${2 * k}v${2 * k}h${-2 * k}Z`
    : `M${cx} ${cy - k}L${cx + k} ${cy}L${cx} ${cy + k}L${cx - k} ${cy}Z`
}

/** How the open visit ended before its last dart, in words: a bust or no outshot; null while it's open. */
export function visitEnd(g: Pick<DefuseGame, 'visit'>): 'Bust' | 'No outshot' | null {
  const last = g.visit.at(-1)?.result
  return last === 'bust' ? 'Bust' : last === 'noout' ? 'No outshot' : null
}

/** Each colour's insulation: the wire itself and its shade (the bomb artboards' colours). */
export const WIRE_INK: Record<Wire['colour'], { main: string; shade: string }> = {
  grey: { main: '#b4b5aa', shade: '#5d5e56' },
  blue: { main: '#3d8bff', shade: '#1d4f9e' },
  yellow: { main: '#f3c76a', shade: '#8a6a1e' },
}

/** The time left at `now` (ms since the epoch): the full time before the first dart, the result once over. */
export function msLeft(g: Pick<DefuseGame, 'deadline' | 'startedAt' | 'timeLeftMs' | 'outcome' | 'cfg'>, now: number): number {
  if (g.outcome !== null) return g.timeLeftMs ?? 0
  if (g.startedAt === null || g.deadline === null) return g.cfg.timeS * 1000
  return Math.max(0, g.deadline - now)
}

/**
 * The server's clock minus this device's (ms), so the countdown runs on the server's time: learnt from a
 * snapshot a new input just caused (its `serverNow`, the server's time of that input, is then the server's
 * now), else kept. The first snapshot a page sees (`seen` undefined) can come minutes after its last input,
 * so it teaches nothing.
 */
export const nextOffset = (seen: number | null | undefined, serverNow: number | null, deviceNow: number, offset: number): number =>
  seen === undefined || serverNow === null || serverNow === seen ? offset : serverNow - deviceNow

/** The clock turns urgent in the last 30 s and in the last 10 s. */
export const urgency = (ms: number): 'calm' | 'hurry' | 'final' => (ms <= 10_000 ? 'final' : ms <= 30_000 ? 'hurry' : 'calm')

/** The seconds the caller warns at: "thirty seconds", "ten seconds". */
export const TIME_CALLS = [30, 10] as const

/**
 * The warning to call as the clock goes from `before` ms left (the last tick, null on the first) to `ms`:
 * one of TIME_CALLS when it just passed it, else null. A penalty that jumps the clock past one (it then
 * lands more than a second under it), a page opened late and a stopped clock call nothing.
 */
export function timeCall(before: number | null, ms: number, running: boolean): (typeof TIME_CALLS)[number] | null {
  if (!running || before === null) return null
  return TIME_CALLS.find(s => before > s * 1000 && ms <= s * 1000 && ms > (s - 1) * 1000) ?? null
}

/** The countdown beeps in the last this many seconds. */
export const BEEP_FROM_S = 20

/**
 * The second to beep for at `ms` left, or null: one beep per whole second from 20 down to 1, never twice for
 * the same second (`last`), none while the clock isn't running or once it reached 0 (the boom takes over).
 */
export function countdownBeep(ms: number, last: number | null, running: boolean): number | null {
  const s = Math.ceil(ms / 1000)
  return running && ms > 0 && s <= BEEP_FROM_S && s !== last ? s : null
}

/** How often the screen asks the server again once its countdown reached 0 (the server may be behind). */
export const CLOCK_RETRY_MS = 2_000

/** What's left of each wire before each dart of the open visit: the slots' "57 → 40". */
export function leavesBefore(g: Pick<DefuseGame, 'visit' | 'wires'>): number[] {
  const left = new Map<number, number>()
  return g.visit.map(d => {
    const before = left.get(d.wire) ?? g.wires[d.wire].number
    left.set(d.wire, before - d.points)
    return before
  })
}

/** The live wire's tag on the bomb: "1 BIG DART · 72 LEFT". */
export const liveTag = (w: Wire): string => `${TIER_LABEL[w.colour]} · ${w.left ?? w.number} left`.toUpperCase()

/** How long the bomb's wire animations play (the cut's tag is the longest), in ms. */
export const WIRE_FX_MS = 2_200

/** What the bomb plays for one new dart: every wire jiggles, and the wire it cut (if any) springs apart. */
export type WireFx = { cut: number | null }

/**
 * The wire animation for the step from `prev` to `next`, from the dart counter: only a step that adds exactly
 * one dart plays one, so never the first snapshot (a page load), a reconnect, a correction or an undo.
 */
export function wireFx(prev: Pick<DefuseGame, 'darts' | 'wires'> | null, next: Pick<DefuseGame, 'darts' | 'wires'>): WireFx | null {
  if (!prev || next.darts !== prev.darts + 1) return null
  const cut = next.wires.findIndex((w, i) => w.cut && !prev.wires[i]?.cut)
  return { cut: cut < 0 ? null : cut }
}
