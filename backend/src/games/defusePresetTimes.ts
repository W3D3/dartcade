// Where Bomb Defusal reads its preset times when a game starts: the code's until index.ts sets the
// number flags' values.
import { PRESETS, type Preset } from '../shared/defuse.js'

export type PresetTimes = Record<Preset, () => Promise<number>>

let source: PresetTimes = {
  easy: () => Promise.resolve(PRESETS.easy.timeS),
  normal: () => Promise.resolve(PRESETS.normal.timeS),
  hard: () => Promise.resolve(PRESETS.hard.timeS),
}

export function setPresetTimes(s: PresetTimes): void {
  source = s
}

export const presetTimes = (): PresetTimes => source
