import { afterEach, describe, expect, it } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { ARTIFACTS } from '$shared/dungeon/content/artifacts'
import DungeonBattleHost from './DungeonBattleHost.svelte'
import { game, hero } from './dungeonFixtures'
import type { DungeonGame } from '$lib/api/game-ws'

const open: (() => void)[] = []
afterEach(() => open.splice(0).forEach(f => f()))

function setup(heroes: DungeonGame['heroes']) {
  const target = document.createElement('div')
  document.body.append(target)
  const app = mount(DungeonBattleHost, { target, props: { initial: game({ heroes }) } })
  open.push(() => {
    void unmount(app)
    target.remove()
  })
  flushSync()
  const plate = (name: string) => target.querySelector<HTMLButtonElement>(`button[aria-label^="${name}, HP"]`)!
  const popup = () => document.querySelector('[data-testid="hero-loadout"]')
  return { plate, popup }
}

describe('hero loadout popup', () => {
  it('opens on click for any hero, with live content, and closes on Escape', async () => {
    const { plate, popup } = setup([hero(0), hero(1, { artifacts: ['pinCushion', 'tinderbox'], block: 7 })])
    expect(popup()).toBeNull()
    plate('Max').click()
    await expect.poll(popup).not.toBeNull()
    const text = popup()!.textContent
    expect(text).toContain(ARTIFACTS.pinCushion.description)
    expect(text).toContain(ARTIFACTS.tinderbox.description)
    expect(text).toContain('Block 7')
    expect(popup()!.querySelectorAll('[data-testid="loadout-artifact"]')).toHaveLength(2)
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await expect.poll(popup).toBeNull()
  })

  it('opens from the keyboard', async () => {
    const { plate, popup } = setup([hero(0), hero(1)])
    plate('Lena').focus()
    plate('Lena').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await expect.poll(popup).not.toBeNull()
  })

  it('says so with no artifacts, and greys a downed hero', async () => {
    const { plate, popup } = setup([hero(0), hero(1, { hp: 0, artifacts: [] })])
    plate('Max').click()
    await expect.poll(popup).not.toBeNull()
    expect(popup()!.textContent).toContain('No artifacts yet')
    expect(popup()!.textContent).toContain('down')
    expect(popup()!.className).toContain('grayscale')
  })

  it('keeps the plate readable: the button names the hero with their HP and block', () => {
    const { plate } = setup([hero(0), hero(1, { hp: 12, block: 7 })])
    expect(plate('Max').getAttribute('aria-label')).toBe('Max, HP 12 of 80, block 7: show loadout')
  })
})
