import { afterEach, describe, expect, it } from 'vitest'
import { defencesAt, ENEMIES } from '$shared/dungeon/content/enemies'
import { flushSync, mount, unmount } from 'svelte'
import type { DungeonGame } from '$lib/api/game-ws'
import DungeonBattleHost from './DungeonBattleHost.svelte'
import { dart, game, skeleton, slime, view } from './dungeonFixtures'

// The battle board marks the next dart's target: the front enemy, with the defences it has now
const withDefences = (
  g: DungeonGame,
  target: string,
  defences: Record<string, Pick<ReturnType<typeof view>, 'weak' | 'resist' | 'immune'>>,
) => ({
  ...g,
  battle: {
    ...g.battle!,
    target,
    enemies: g.battle!.enemies.map(e => ({ ...e, ...(defences[e.uid] ?? {}) })),
  },
})
const base = game({ battle: { ...game().battle!, enemies: [view(slime), view(skeleton)] } })
const DEFENCES = {
  e0: { weak: [{ number: 19 }], resist: [], immune: [] },
  e1: { weak: [], resist: [{ ring: 'single' as const }], immune: [{ number: 7 }] },
}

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
  return {
    set: (g: DungeonGame) => {
      app.set(g)
      flushSync()
    },
    regions: (mark: string) =>
      [...target.querySelectorAll(`[data-testid="defence-segment"][data-mark="${mark}"]`)].map(p => p.getAttribute('data-region')),
    legend: () => target.querySelector('[data-testid="defence-legend"]')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
    target,
    overlayPointerEvents: () => target.querySelector<SVGElement>('[data-testid="defence-overlay"]')?.style.pointerEvents,
  }
}

describe('the defence marks on the battle board', () => {
  it('marks the front enemy’s weak segments across all three rings of its number, and never takes a tap', () => {
    const ui = setup(withDefences(base, 'e0', DEFENCES))
    expect(ui.regions('weak')).toEqual(['19-single', '19-double', '19-treble'])
    expect(ui.regions('resist')).toEqual([])
    expect(ui.overlayPointerEvents()).toBe('none')
    expect(ui.legend()).toBe('Weak: 19')
  })

  it('switches to the next enemy when the front one dies', () => {
    const ui = setup(withDefences(base, 'e0', DEFENCES))
    ui.set(withDefences(base, 'e1', DEFENCES))
    expect(ui.regions('weak')).toEqual([])
    expect(ui.regions('immune')).toEqual(['7-single', '7-double', '7-treble'])
    expect(ui.regions('resist')).toEqual(expect.arrayContaining(['20-single', '1-single']))
    expect(ui.regions('resist')).not.toContain('7-single')
    expect(ui.legend()).toBe('Strong: singles Immune: 7')
  })

  it('follows a boss phase: the same enemy gets new marks as its defences change', () => {
    const ui = setup(withDefences(base, 'e1', DEFENCES))
    ui.set(withDefences(base, 'e1', { e1: { weak: [{ ring: 'bull' }], resist: [], immune: [] } }))
    expect(ui.regions('weak')).toEqual(['bull', 'bullseye'])
    expect(ui.regions('immune')).toEqual([])
  })

  it('shows the Warden’s middle phase from the content: 19 weak between the immune 7 and 3', () => {
    const hp = ENEMIES.dungeonWarden.hp
    const ui = setup(withDefences(base, 'e1', { e1: defencesAt({ kind: 'dungeonWarden', hp: hp / 2, maxHp: hp }) }))
    expect(ui.regions('weak')).toEqual(['19-double', '19-treble'])
    expect(ui.regions('immune')).toEqual(expect.arrayContaining(['7-single', '7-treble', '3-single', '3-double']))
    expect(ui.legend()).toBe('Weak: 19 Strong: singles Immune: 7, 3')
  })

  it('marks nothing once no enemy is left', () => {
    const ui = setup({ ...base, battle: { ...base.battle!, target: null } })
    expect(ui.regions('weak')).toEqual([])
    expect(ui.legend()).toBeNull()
  })
})

describe('the battle board’s paint order', () => {
  it('draws the darts over the defence marks, the lit segments and the segment items', () => {
    const ui = setup(withDefences({ ...base, currentVisitDarts: [dart('S19', 19, 1, 19)] }, 'e0', DEFENCES))
    const last = ui.target.querySelector('[data-last-dart]')!
    for (const id of ['defence-overlay', 'lit-segment', 'item-segment']) {
      const mark = ui.target.querySelector(`[data-testid="${id}"]`)!
      expect(mark.compareDocumentPosition(last) & Node.DOCUMENT_POSITION_FOLLOWING, id).toBeTruthy()
    }
  })

  it('shades the number a segment item sits on, not a dot', () => {
    const ui = setup({
      ...base,
      items: [
        { number: 19, item: 'whetstoneRune' },
        { number: 19, item: 'stoneWall' },
        { number: 25, item: 'stoneWall' },
      ],
    })
    const shaded = [...ui.target.querySelectorAll('[data-testid="item-segment"]')]
    expect(shaded.map(p => [p.getAttribute('data-number'), p.textContent])).toEqual([
      ['19', 'Whetstone Rune, Stone Wall on 19'],
      ['25', 'Stone Wall on 25'],
    ])
  })
})
