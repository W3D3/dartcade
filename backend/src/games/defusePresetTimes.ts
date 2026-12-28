// Where Bomb Defusal reads its preset times when a game starts: the code's until index.ts sets the
// number flags' values.
import { PRESETS, type Preset } from '../shared/defuse.js'

export type PresetTimes = Record<Preset, () => Promise<number>>

const fixed = (p: Preset) => () => Promise.resolve(PRESETS[p].timeS)

let source: PresetTimes = {
  easy: fixed('easy'),
  normal: fixed('normal'),
  medium: fixed('medium'),
  hard: fixed('hard'),
  extreme: fixed('extreme'),
}

export function setPresetTimes(s: PresetTimes): void {
  source = s
}

export const presetTimes = (): PresetTimes => source
