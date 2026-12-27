// Bomb Defusal's words for the screens: the rules line and the header (Defuse-Solo, Defuse-Coop).
import type { DefuseGame } from '$lib/api/game-ws'
import { derived, get, type Readable } from 'svelte/store'
import { PRESET_TIME_FLAGS, PRESETS, resolvePresetTime, specOf, type BombSpec, type Difficulty, type Preset } from '$shared/defuse'
import { numberFlag } from '../flags.js'
import { fmtClock } from '../missions/view.js'

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard', custom: 'Custom' }

/** "Solo · Normal · 6 wires · 6:30", "Co-op · 3 players · Hard · 7 wires · 7:30" */
export const bombLine = (difficulty: Difficulty, wires: number, timeS: number, players: number): string =>
  [players > 1 ? `Co-op · ${players} players` : 'Solo', DIFFICULTY_LABEL[difficulty], `${wires} wires`, fmtClock(timeS * 1000)].join(' · ')

const timeFlag = (p: Preset) => numberFlag(PRESET_TIME_FLAGS[p], PRESETS[p].timeS)

let times: Readable<Record<Preset, number>> | undefined

/** What the presets' times are now (the admin-tunable flags), for a game not started yet. Built on first use, so importing this file reads no flag. */
export const presetTimes = (): Readable<Record<Preset, number>> =>
  (times ??= derived([timeFlag('easy'), timeFlag('normal'), timeFlag('hard')], ([easy, normal, hard]) => ({
    easy: resolvePresetTime('easy', easy),
    normal: resolvePresetTime('normal', normal),
    hard: resolvePresetTime('hard', hard),
  })))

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
export type Finish = Wire['finish']

/** The wire's out rule, as the legend and the live wire card name it. */
export const FINISH_LABEL: Record<Finish, string> = { any: 'Straight out', master: 'Master out', double: 'Double out' }

/** What the last dart must be, in words. */
export const FINISH_HINT: Record<Finish, string> = {
  any: 'Any scoring dart cuts it',
  master: 'Finish on a double, a treble or the bull',
  double: 'Finish on a double or the bull',
}

/** The last dart a wire needs, for "needs …". */
export const FINISH_NEEDS: Record<Finish, string> = { any: 'any dart', master: 'a double, treble or bull', double: 'a double or bull' }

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

/** The live wire's tag on the bomb: "DOUBLE OUT · 40 LEFT". */
export const liveTag = (w: Wire): string => `${FINISH_LABEL[w.finish]} · ${w.left ?? w.number} left`.toUpperCase()
