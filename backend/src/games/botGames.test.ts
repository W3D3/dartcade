// Bots playing whole games of every mode they support, through the real reducers.
import { describe, expect, it } from 'vitest'
import { atcModule } from './atc.js'
import { p121Game } from './p121.js'
import { catch40Game } from './catch40.js'
import { hiloGame } from './hilo.js'
import { shanghaiGame } from './shanghai.js'
import { bobs27Game } from './bobs27.js'
import { soccerGame } from './soccer.js'
import { supportsBots } from './index.js'
import { playBotGame, winRate, type BotModule } from '../test/botGames.js'
import { seededRng } from '../session/rng.js'
import type { Segment } from '../shared/board.js'

const S1: Segment = { name: 'S1', number: 1, bed: 'SingleOuter', multiplier: 1 }

// Short versions of each game, so hundreds of them stay quick
// `maxSeats`: a mode for fewer seats skips the bigger games
const MODES: { name: string; module: BotModule; config: object; maxSeats?: number }[] = [
  { name: 'Around the Clock', module: atcModule, config: { ...atcModule.defaultConfig, finishOn: 'twenty' } },
  { name: '121 Checkout', module: p121Game, config: { ...p121Game.defaultConfig, startTarget: 81, tries: 5 } },
  { name: 'Catch 40', module: catch40Game, config: catch40Game.defaultConfig },
  { name: 'Higher Lower', module: hiloGame, config: hiloGame.defaultConfig },
  { name: 'Shanghai', module: shanghaiGame, config: { ...shanghaiGame.defaultConfig, end: 5 } },
  { name: "Bob's 27", module: bobs27Game, config: bobs27Game.defaultConfig },
  { name: 'Dart Soccer', module: soccerGame, config: { ...soccerGame.defaultConfig, goals: 5 }, maxSeats: 2 },
]

describe.each(MODES)('$name bots', ({ module, config, maxSeats = Infinity }) => {
  it('can be seated', () => {
    expect(supportsBots(module.id)).toBe(true)
  })

  it('finish bot-vs-bot games with a seat that played as the winner', () => {
    const rng = seededRng(3)
    for (const levels of [
      [1, 1],
      [5, 15],
      [20, 20],
      [8, 12, 16],
    ].filter(levels => levels.length <= maxSeats)) {
      const { view } = playBotGame(
        module,
        config,
        levels.map(level => ({ level })),
        rng,
      )
      if (view.winner !== null) expect(levels[view.winner]).toBeDefined()
    }
  })

  it('finish a game against a human who throws only single 1s, and win it', () => {
    const { view } = playBotGame(module, config, [{ human: S1 }, { level: 20 }], seededRng(4))
    expect(view.winner).toBe(1)
  })

  // A statistical check with a fixed seed: the same games every run, never flaky
  it('win more often the higher their level', () => {
    expect(winRate(module, config, 10, 1, 60)).toBeGreaterThan(0.8)
    expect(winRate(module, config, 20, 10, 60)).toBeGreaterThan(0.7)
  })
})
