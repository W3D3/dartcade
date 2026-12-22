import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { DEFAULT_CONTENT } from '$shared/dungeon/content/overrides.js'
import { resolveVisit } from '$shared/dungeon/resolve'
import type { DungeonGame } from '$lib/api/game-ws'
import { forceReducedMotion } from '$lib/dungeon/fx/effects'
import RoomSceneHost from './RoomSceneHost.svelte'
import { dart, game, hero, slime, view } from './dungeonFixtures'

// The boss's last dart ends the run at once: its visit still plays on the battle screen before the result
// 68, 10 and 30 damage: the third dart kills it
const boss = { ...slime, hp: 100, maxHp: 100 }
const throws = [
  { number: 19, ring: 'single', score: 19 },
  { number: 20, ring: 'single', score: 20 },
  { number: 20, ring: 'treble', score: 60 },
] as const
const darts = [dart('S19', 19, 1, 19), dart('S20', 20, 1, 20), dart('T20', 20, 3, 60)]
const traceOf = (n: number) =>
  resolveVisit({
    seat: 0,
    visit: throws.slice(0, n),
    heroes: [hero(0), hero(1)],
    enemies: [boss],
    items: [],
    gold: 0,
    content: DEFAULT_CONTENT,
  }).trace
const fighting = (n: number): DungeonGame =>
  game({
    cleared: 4,
    battle: { room: 'boss', round: 2, target: 'e0', enemies: [view(boss)], lastEnemyTurn: null },
    trace: n ? traceOf(n) : null,
    currentVisitDarts: darts.slice(0, n),
  })
const won = game({ phase: 'ended', outcome: 'victory', winner: 0, cleared: 5, battle: null, trace: traceOf(3), currentVisitDarts: darts })

let stop: (() => void) | null = null
beforeEach(() => {
  vi.useFakeTimers()
  forceReducedMotion(false)
})
afterEach(() => {
  stop?.()
  forceReducedMotion(null)
  vi.useRealTimers()
})

function mountFight() {
  expect([traceOf(2).enemies[0].hpAfter, traceOf(3).enemies[0].hpAfter]).toEqual([22, 0])
  const target = document.createElement('div')
  document.body.append(target)
  const app = mount(RoomSceneHost, { target, props: { initial: fighting(0) } })
  stop = () => {
    void unmount(app)
    target.remove()
  }
  flushSync()
  const step = (g: DungeonGame) => {
    app.set(g)
    flushSync()
  }
  // Each beat's timer is set once the last one's state flushed, so time moves in small steps
  const wait = (ms: number) => {
    for (let t = 0; t < ms; t += 50) {
      vi.advanceTimersByTime(50)
      flushSync()
    }
  }
  const screen = () =>
    target.querySelector('[data-testid="dungeon-end"]')
      ? 'result'
      : target.querySelector('[data-testid="dungeon-battle"]')
        ? 'battle'
        : null
  const popping = () => target.querySelector('[data-testid="dart-pop"]') !== null
  return { step, wait, screen, popping }
}

describe('the boss’s last visit', () => {
  it('plays the killing dart on the same battle screen, then shows the result without waiting the full hold', () => {
    const ui = mountFight()
    // as in a game: each dart has played out before the next one lands
    for (const n of [1, 2]) {
      ui.step(fighting(n))
      ui.wait(3000)
      expect(ui.popping()).toBe(false)
    }
    ui.step(won)
    expect(ui.screen()).toBe('battle')
    expect(ui.popping()).toBe(true)
    ui.wait(1000)
    expect(ui.screen()).toBe('battle')
    ui.wait(5000)
    expect(ui.screen()).toBe('result')
  })

  it('a tap skips to the result', () => {
    const ui = mountFight()
    ui.step(fighting(1))
    ui.step(fighting(2))
    ui.step(won)
    expect(ui.screen()).toBe('battle')
    window.dispatchEvent(new MouseEvent('click'))
    flushSync()
    ui.wait(1000)
    expect(ui.screen()).toBe('result')
  })
})
