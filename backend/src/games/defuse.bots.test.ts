// Bots defusing whole bombs against the clock, through the reducer: this is where the presets' times
// are tuned (a minute per wire and 30 s for takeouts; the measured rates are below).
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

describe('Bomb Defusal bots', () => {
  it('can be seated', () => expect(supportsBots('defuse')).toBe(true))

  // Seeded, so always the same games: never flaky
  it.each(['easy', 'normal', 'hard'] as const)('defuse %s more often the higher their level', difficulty => {
    const [low, mid, high] = [3, 10, 18].map(level => rate(difficulty, level, 100))
    expect(mid).toBeGreaterThanOrEqual(low)
    expect(high).toBeGreaterThanOrEqual(mid)
    expect(high).toBeGreaterThan(low)
  })

  // Measured over 200 games at levels 3, 10 and 18: Easy 94.5/100/100%, Normal 1/68.5/100%, Hard 0/41/100%
  it('defuse Normal about seven times in ten at level 10, and rarely at level 3', () => {
    const r = rate('normal', 10)
    expect(r).toBeGreaterThan(0.6)
    expect(r).toBeLessThan(0.8)
    expect(rate('normal', 3)).toBeLessThan(0.3)
  })

  it('defuse Hard about four times in ten at level 10', () => {
    const r = rate('hard', 10)
    expect(r).toBeGreaterThan(0.3)
    expect(r).toBeLessThan(0.55)
  })
})
