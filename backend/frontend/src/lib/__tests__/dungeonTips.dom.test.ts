import { afterEach, describe, expect, it } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { ARTIFACTS } from '$shared/dungeon/content/artifacts'
import { CLASSES } from '$shared/dungeon/content/classes'
import { DUNGEON_RULES } from '$shared/dungeon/rules'
import { tipGate } from '$lib/dungeon/tipGate.svelte'
import PopChip from '$lib/components/dungeon/PopChip.svelte'
import DungeonBattleHost from './DungeonBattleHost.svelte'
import { game } from './dungeonFixtures'

// The mechanics' tooltips on the battle screen: opened by hover or a tap, with the live numbers
let app: ReturnType<typeof mount> | null = null
afterEach(() => {
  if (app) void unmount(app)
  app = null
  tipGate.paused = false
  document.body.innerHTML = ''
})

function setup() {
  const target = document.createElement('div')
  document.body.append(target)
  app = mount(DungeonBattleHost, { target, props: { initial: game() } })
  flushSync()
  /** The trigger of the tooltip whose title starts the page's hidden description. */
  const trigger = (title: string): HTMLElement => {
    const desc = [...target.querySelectorAll<HTMLElement>('span.sr-only[id^="tip-"]')].find(s => s.textContent.startsWith(`${title}.`))
    const el = desc && target.querySelector<HTMLElement>(`[aria-describedby="${desc.id}"]`)
    if (!el) throw new Error(`no tooltip for ${title}`)
    return el
  }
  // A closing tip lingers for its exit animation (none in happy-dom), so it counts as shut once it says so
  const shown = () => document.querySelector<HTMLElement>('[data-testid="dg-tip"]:not([data-state="closed"])')
  const settle = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve()
    flushSync()
  }
  return { target, trigger, shown, settle }
}

const pointer = (type: string, pointerType: string) => new PointerEvent(type, { pointerType, bubbles: true })

describe('dungeon tooltips', () => {
  it('hovering the enemy telegraph shows its name, damage and rule', async () => {
    const { trigger, shown, settle } = setup()
    expect(shown()).toBeNull()
    trigger('Slime Slam').dispatchEvent(pointer('pointerenter', 'mouse'))
    await settle()
    expect(shown()?.getAttribute('role')).toBe('tooltip')
    expect(shown()?.textContent).toContain('Slime Slam')
    expect(shown()?.textContent).toContain('hits every living hero for 6')
  })

  it('a hero plate opens the loadout with the class rule and the Block rule at the hero’s numbers', async () => {
    const { target, settle } = setup()
    target.querySelector<HTMLElement>('[data-testid="hero-plate"]')?.click()
    await settle()
    const loadout = document.querySelector('[data-testid="hero-loadout"]')
    expect(loadout?.textContent).toContain(CLASSES.healer.name)
    expect(loadout?.querySelector('[data-testid="loadout-rules"]')?.textContent).toContain('5 soaks the next hit')
  })

  it('every trigger points at a description for screen readers', () => {
    const { trigger } = setup()
    const el = trigger('Hit points')
    expect(document.getElementById(el.getAttribute('aria-describedby') ?? '')?.textContent).toContain('Hit points')
  })

  it('stays shut while a dart plays or the enemies act', async () => {
    const { trigger, shown, settle } = setup()
    tipGate.paused = true
    trigger('Round').dispatchEvent(pointer('pointerenter', 'mouse'))
    await settle()
    expect(shown()).toBeNull()
  })

  it('names the darts per visit from the engine rule', async () => {
    const { trigger, shown, settle } = setup()
    trigger('Visit').dispatchEvent(pointer('pointerenter', 'mouse'))
    await settle()
    expect(shown()?.textContent).toContain(`${DUNGEON_RULES.dartsPerVisit} darts a visit`)
  })

  it('a pop chip carries a tooltip in the visit rows but none over the enemy', () => {
    const step = { source: 'artifact', id: 'pinCushion', effect: 'base_add', value: 10, base: 29, mult: 1, target: 'e0' } as const
    for (const tip of [true, false]) {
      const target = document.createElement('div')
      document.body.append(target)
      app = mount(PopChip, { target, props: { step, tip } })
      flushSync()
      expect(target.querySelector('[data-testid="pop-chip"]')).not.toBeNull()
      expect(target.querySelector('[aria-describedby]') !== null).toBe(tip)
      void unmount(app)
      app = null
    }
  })

  it('the floor reads as whole words in each of its two wordings (a flex box drops the spaces at a child’s edges)', () => {
    const { trigger } = setup()
    expect([...trigger('Floor').children].map(c => c.textContent)).toEqual(['Floor 2 of 9', 'Floor 2/9'])
  })

  it('a hero’s HP and an enemy’s HP explain different rules', async () => {
    const { target, trigger, settle } = setup()
    const enemy = document.getElementById(trigger('Hit points').getAttribute('aria-describedby') ?? '')?.textContent ?? ''
    expect(enemy).toContain('slain')
    expect(enemy).not.toContain('fallen')
    target.querySelector<HTMLElement>('[data-testid="hero-plate"]')?.click()
    await settle()
    const hero = document.querySelector('[data-testid="loadout-rules"]')?.textContent ?? ''
    expect(hero).toContain('fallen for the rest of the run')
    expect(hero).not.toContain('slain')
  })

  it('a chip’s tooltip says why it fired: the artifact, the enemy’s weak spot, the item’s number', () => {
    const tipOf = (step: Record<string, unknown>) => {
      const target = document.createElement('div')
      document.body.append(target)
      app = mount(PopChip, {
        target,
        props: { step: step as never, dart: { number: 19, ring: 'double' }, items: { whetstoneRune: 'Whetstone Rune' } },
      })
      flushSync()
      const id = target.querySelector('[aria-describedby]')!.getAttribute('aria-describedby')!
      const text = document.getElementById(id)!.textContent
      void unmount(app)
      app = null
      return text
    }
    const at = { base: 19, mult: 1, target: 'e0' }
    expect(tipOf({ source: 'artifact', id: 'pinCushion', effect: 'base_add', value: 10, ...at })).toBe(
      `${ARTIFACTS.pinCushion.name}. ${ARTIFACTS.pinCushion.text}`,
    )
    expect(tipOf({ source: 'weakness', id: 'slime', effect: 'mult_mul', value: 2, ...at })).toContain('darts there deal x2 damage')
    expect(tipOf({ source: 'segment', id: 'whetstoneRune', effect: 'base_add', value: 10, ...at })).toBe(
      'Whetstone Rune. It sits on 19, and this dart hit 19. It fires for every hero who hits its number, for the rest of the run.',
    )
  })
})
