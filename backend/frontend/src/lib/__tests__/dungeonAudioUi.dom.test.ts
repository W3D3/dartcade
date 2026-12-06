import { afterEach, describe, expect, it } from 'vitest'
import { flushSync, mount, tick, unmount, type Component } from 'svelte'
import DungeonAudioButton from '$lib/components/dungeon/audio/DungeonAudioButton.svelte'
import DungeonAudioControls from '$lib/components/dungeon/audio/DungeonAudioControls.svelte'
import SoundLab from '$lib/components/dungeon/audio/SoundLab.svelte'
import { SOUND_ENTRIES } from '$lib/dungeon/audio/lab'
import { defaultSettings, type GameSettings } from '$lib/gameSettings.js'

describe('the Dungeon sound controls', () => {
  let target: HTMLElement
  let app: ReturnType<typeof mount> | null = null
  const settings: GameSettings = { ...defaultSettings }

  const open = <P extends Record<string, unknown>>(component: Component<P>, props: P) => {
    target = document.createElement('div')
    document.body.append(target)
    app = mount(component, { target, props })
    flushSync()
  }
  afterEach(() => {
    if (app) void unmount(app)
    app = null
    document.body.replaceChildren()
    Object.assign(settings, defaultSettings)
  })

  it('shows the two volumes and the switches with the device settings', () => {
    open(DungeonAudioControls, { settings })
    const sliders = [...document.querySelectorAll('[role="slider"]')]
    expect(sliders.map(s => s.getAttribute('aria-valuenow'))).toEqual(['40', '70'])
    expect([...document.querySelectorAll('[role="switch"]')].map(s => s.getAttribute('aria-checked'))).toEqual(['false', 'true'])
  })

  it('mutes everything with its switch in the popover of the speaker, and the speaker shows it', async () => {
    open(DungeonAudioButton, { settings })
    const button = document.querySelector<HTMLElement>('[data-testid="dungeon-audio-button"]')!
    expect(button.getAttribute('aria-label')).toBe('Sound settings')
    button.click()
    await tick()
    flushSync()
    const mute = document.querySelector<HTMLElement>('[role="switch"][aria-labelledby="header-audio-muted"]')!
    expect(mute).not.toBeNull()
    mute.click()
    flushSync()
    expect(settings.dungeonMuted).toBe(true)
    void unmount(app!)
    document.body.replaceChildren()
    open(DungeonAudioButton, { settings })
    expect(document.querySelector('[data-testid="dungeon-audio-button"]')?.getAttribute('aria-label')).toBe('Sound settings (muted)')
  })

  it('lists every sound in the lab, with its source', () => {
    open(SoundLab, {})
    const rows = [...document.querySelectorAll('[data-testid="sound-entry"]')]
    expect(rows.map(r => r.getAttribute('data-id')).sort()).toEqual(SOUND_ENTRIES.map(e => e.id).sort())
    expect(document.body.textContent).toContain('Placeholder')
    expect(document.body.textContent).not.toContain('Missing file')
  })
})
