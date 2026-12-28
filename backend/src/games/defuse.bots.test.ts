// Bots defusing whole bombs against the clock, through the reducer: this is where the presets' gauge
// (GAUGE.presets in shared/defuse.ts) is calibrated, each preset against the bot of its players' average.
import { describe, expect, it } from 'vitest'
import { throwAt } from '../bots/accuracy.js'
import { sigmaForLevel } from '../bots/levels.js'
import { manualDart } from '../session/manualDart.js'
import { seededRng, type Rng } from '../session/rng.js'
import type { BoardEvent } from '../session/types.js'
import { DARTS_PER_VISIT } from '../shared/darts.js'
import type { Preset } from '../shared/defuse.js'
import { defuseModule, type DefuseState } from './defuse.js'
import { supportsBots } from './index.js'

// A player's pace at the oche: a dart every 4 s, 5 s to take the darts out and step back
const DART_MS = 4_000
const TAKEOUT_MS = 5_000

const TAKEOUT: BoardEvent = { kind: 'takeout.finished', data: {} }

/** One bomb, solo, by a bot of `level`; whether it was defused. */
function defuses(difficulty: Preset, level: number, rng: Rng): boolean {
  const cfg = { ...defuseModule.defaultConfig, difficulty }
  let s: DefuseState = defuseModule.init(cfg, [{ name: 'Bot' }], rng)
  let now = 0
  const over = () => s.phase === 'finished'
  const tick = (ms: number) => {
    now += ms
    s = defuseModule.onClock!(s, now, s)
  }
  while (!over()) {
    for (let d = 0; d < DARTS_PER_VISIT && !over(); d++) {
      const aim = defuseModule.botTarget!(s, 0, d)
      if (aim === 'takeout' || aim === null) break
      tick(DART_MS)
      if (over()) break
      const { segment } = throwAt(aim, sigmaForLevel(level), rng)
      s = defuseModule.onBoardEvent(s, {
        kind: 'dart.detected',
        data: { visit_id: 'sim', index: d, dart: manualDart(segment), source_seq: 0 },
      }).state
    }
    tick(TAKEOUT_MS)
    s = defuseModule.onBoardEvent(s, TAKEOUT).state
  }
  return s.outcome === 'defused'
}

const rate = (difficulty: Preset, level: number, games = 200) => {
  const rng = seededRng(11)
  let won = 0
  for (let g = 0; g < games; g++) if (defuses(difficulty, level, rng)) won++
  return won / games
}

/** The win rate a preset's own bot level should reach. Bots finish better than people of the same average
 *  (they never tire or hesitate), so a person of that average wins less often than this: retune here. */
const TARGET = 0.7

/** Each preset's players' 3-dart average (30, 40, 50, 60, 70) as a bot level: level n averages 15 + 5n (shared/botLevels.ts). */
const CALIBRATION: Record<Preset, number> = { easy: 3, normal: 5, medium: 7, hard: 9, extreme: 11 }
const PRESET_KEYS = Object.keys(CALIBRATION) as Preset[]

// Measured over 200 games at levels 3, 5, 7, 9, 11 (a preset's own level in brackets):
// Easy [77.5] 95 100 100 100, Normal 16.5 [69] 92 99.5 100, Medium 0.5 25 [63] 93.5 99.5,
// Hard 0 8.5 39.5 [76.5] 92.5, Extreme 0 0 8.5 28.5 [69.5]
describe('Bomb Defusal bots', () => {
  it('can be seated', () => expect(supportsBots('defuse')).toBe(true))

  // Seeded, so always the same games: never flaky
  it.each(PRESET_KEYS)('defuse %s about as often as TARGET at its own level', preset =>
    expect(Math.abs(rate(preset, CALIBRATION[preset]) - TARGET)).toBeLessThan(0.15),
  )

  it.each([3, 7, 11])('at level %i, win less often the harder the preset', level => {
    const rates = PRESET_KEYS.map(p => rate(p, level))
    for (let i = 1; i < rates.length; i++) expect(rates[i], PRESET_KEYS[i]).toBeLessThanOrEqual(rates[i - 1])
  })

  it('at level 7, win strictly less often on each harder preset', () => {
    const rates = PRESET_KEYS.map(p => rate(p, 7))
    for (let i = 1; i < rates.length; i++) expect(rates[i], PRESET_KEYS[i]).toBeLessThan(rates[i - 1])
  })
})
