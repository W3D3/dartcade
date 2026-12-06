import { afterEach, describe, expect, it } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import type { DungeonEnemy, DungeonGame } from '$lib/api/game-ws'
import { defencesAt } from '$shared/dungeon/content/enemies'
import DungeonBattleHost from './DungeonBattleHost.svelte'
import { game, slime, view } from './dungeonFixtures'

// A Clockmaster in front with its clock on `at`: its marks as the engine gives them
function clockmaster(at: number, streak = 0, stunned = false): DungeonEnemy {
  const clock = { at, streak }
  const { weak, resist, immune } = defencesAt({ kind: 'clockmaster', hp: 200, maxHp: 200, clock })
  return {
    ...view({ ...slime, kind: 'clockmaster', hp: 200, maxHp: 200 }),
    name: 'Clockmaster',
    sprite: 'clockmaster',
    clock,
    stunned,
    weak,
    resist,
    immune,
  }
}
const withClockmaster = (e: DungeonEnemy): DungeonGame => game({ battle: { ...game().battle!, target: e.uid, enemies: [e] } })

const mounted: Array<() => void> = []
afterEach(() => mounted.splice(0).forEach(f => f()))
function setup(initial: DungeonGame) {
  const target = document.createElement('div')
  document.body.append(target)
  const app = mount(DungeonBattleHost, { target, props: { initial } })
  mounted.push(() => {
    void unmount(app)
    target.remove()
  })
  flushSync()
  const text = (sel: string) => target.querySelector(sel)?.textContent.replace(/\s+/g, ' ').trim() ?? null
  return {
    set: (g: DungeonGame) => {
      app.set(g)
      flushSync()
    },
    numbers: (mark: string) => [
      ...new Set(
        [...target.querySelectorAll(`[data-testid="defence-segment"][data-mark="${mark}"]`)].map(p =>
          Number(p.getAttribute('data-region')?.split('-')[0]),
        ),
      ),
    ],
    legend: () => text('[data-testid="defence-legend"]'),
    pips: () => [...target.querySelectorAll('[data-testid="streak"] > span')].map(p => p.hasAttribute('data-filled')),
    streakLabel: () => target.querySelector('[data-testid="streak"]')?.getAttribute('aria-label'),
    intent: () => text('[data-testid="intent"]'),
    plate: () => text('[data-testid="enemy"]'),
  }
}

describe('the Clockmaster on the battle screen', () => {
  it('marks its clock number weak and the two beside it immune, and the legend says so', () => {
    const ui = setup(withClockmaster(clockmaster(1)))
    expect(ui.numbers('weak')).toEqual([1])
    expect(ui.numbers('immune').sort((a, b) => a - b)).toEqual([18, 20])
    expect(ui.legend()).toContain('Weak: 1')
    expect(ui.legend()).toMatch(/Immune: (20, 18|18, 20|18 and 20|20 and 18)/)
  })

  it('follows the clock after a dart: on the 3 the 17 and 19 are immune', () => {
    const ui = setup(withClockmaster(clockmaster(1)))
    ui.set(withClockmaster(clockmaster(3, 1)))
    expect(ui.numbers('weak')).toEqual([3])
    expect(ui.numbers('immune').sort((a, b) => a - b)).toEqual([17, 19])
    expect(ui.legend()).toContain('Weak: 3')
  })

  it('shows the clock number and its streak as three pips on the plate', () => {
    const ui = setup(withClockmaster(clockmaster(7, 2)))
    expect(ui.pips()).toEqual([true, true, false])
    expect(ui.streakLabel()).toBe('2 of 3 hits in a row')
    expect(ui.plate()).toContain('7')
  })

  it('stunned, its intent reads Stunned and its plate carries the stun', () => {
    const ui = setup(withClockmaster(clockmaster(5, 0, true)))
    expect(ui.intent()).toContain('Stunned')
    expect(ui.intent()).toContain('skips Slime Slam')
    const plain = setup(withClockmaster(clockmaster(5)))
    expect(plain.intent()).not.toContain('Stunned')
  })
})
