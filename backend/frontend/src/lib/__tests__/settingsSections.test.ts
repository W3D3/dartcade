import { describe, it, expect } from 'vitest'
import { render } from 'svelte/server'
import { visibleModes } from '../gameModes.js'
import { GAME_MODES } from '../gameModes.js'
import { GENERAL_SWITCHES, MODE_PREFS, prefModes } from '../settings/gamePrefs.js'
import CoachTargetSelect from '../components/coach/CoachTargetSelect.svelte'
import { boardsRedirect, sectionOf, SETTINGS_SECTIONS } from '../settings/sections.js'
import { defaultSettings } from '../gameSettings.js'
import { gameModes } from '../gameModes.js'
import GamePrefs from '../components/settings/GamePrefs.svelte'
import SoundEffects from '../components/settings/SoundEffects.svelte'
import BoardsEmpty from '../components/boards/BoardsEmpty.svelte'

describe('Settings sections', () => {
  it("lists the sections in the design's order, Lights and Webhooks behind their flags", () => {
    expect(SETTINGS_SECTIONS.map(s => s.id)).toEqual(['profile', 'game', 'boards', 'lights', 'caller', 'webhooks'])
    expect(SETTINGS_SECTIONS.find(s => s.id === 'lights')).toMatchObject({ flag: 'lights.enabled' })
    expect(SETTINGS_SECTIONS.find(s => s.id === 'webhooks')).toMatchObject({ flag: 'webhooks.enabled' })
  })

  it('opens a known section; the bare route and unknown ones are none', () => {
    expect(sectionOf('boards')).toBe('boards')
    expect(sectionOf('caller')).toBe('caller')
    expect(sectionOf('lights')).toBe('lights')
    expect(sectionOf('toString')).toBeNull()
    expect(sectionOf(undefined)).toBeNull()
    expect(sectionOf('nope')).toBeNull()
  })

  it('opens the old Sounds address as Caller & sounds', () => {
    expect(sectionOf('sounds')).toBe('caller')
    expect(SETTINGS_SECTIONS.map(s => s.id)).not.toContain('sounds')
  })

  it('sends the old Boards page to the Boards section, keeping ?pair', () => {
    expect(boardsRedirect('')).toBe('/settings/boards')
    expect(boardsRedirect(undefined)).toBe('/settings/boards')
    expect(boardsRedirect('pair')).toBe('/settings/boards?pair')
  })
})

describe('Game preferences', () => {
  it('shows only switches that have a setting behind them', () => {
    const html = render(GamePrefs, { props: { settings: { ...defaultSettings } } }).body
    for (const label of ['Checkout suggestions', 'Corrections']) expect(html).toContain(label)
    expect(html).not.toContain('Sound effects')
    for (const label of ['Stats panel', 'Score count animation', 'Highlight target segment']) expect(html).not.toContain(label)
    expect(html).not.toContain('Saved on this device')
  })

  it('has no Coach target: that is set on the Coach page', () => {
    const html = render(GamePrefs, { props: { settings: { ...defaultSettings } } }).body
    expect(html).not.toContain('Coach me as')
    expect(render(CoachTargetSelect).body).toContain('Coach me as')
  })

  it('gives each mode with settings one group, General first, and hides modes whose flag is off', () => {
    const off = (modes: string[]) =>
      prefModes(visibleModes(GAME_MODES, k => k !== 'gamemode.dungeon.enabled' || !modes.includes('dungeon'))).map(m => m.id)
    expect(off([])).toEqual(
      Object.keys(MODE_PREFS).sort((a, b) => GAME_MODES.findIndex(m => m.id === a) - GAME_MODES.findIndex(m => m.id === b)),
    )
    expect(off(['dungeon'])).not.toContain('dungeon')
    expect(GENERAL_SWITCHES.map(r => r.key)).toEqual(['checkoutSuggestions'])
    const html = render(GamePrefs, { props: { settings: { ...defaultSettings } } }).body
    for (const label of ['General', 'X01', 'Visit sum', 'Chalkboard', 'Around the Clock', "Other players' targets"])
      expect(html).toContain(label)
    expect(html.match(/id="game-x01"/g)).toHaveLength(1)
  })

  it('keeps every sound effect under Sounds, the sound pack pick only with progression on', () => {
    const html = render(SoundEffects, { props: { settings: { ...defaultSettings } } }).body
    for (const label of ['Effects volume', 'Hit', 'Treble', 'Miss', 'Player switch', 'Bust']) expect(html).toContain(label)
    expect(html).not.toContain('Sound pack for every dart')
    expect(render(SoundEffects, { props: { settings: { ...defaultSettings }, packs: true } }).body).toContain('Sound pack for every dart')
  })

  it("offers X01's own options as New game defaults once the modes are known", () => {
    expect(render(GamePrefs, { props: { settings: { ...defaultSettings } } }).body).not.toContain('New game defaults')
    const opts = (...vs: (string | number)[]) => ({ label: '', options: vs.map(v => ({ value: v, label: String(v) })) })
    gameModes.set([
      {
        id: 'x01',
        defaultConfig: {},
        teams: true,
        supportsBots: true,
        configMeta: { startScore: opts(301, 501, 701), outMode: opts('straight', 'double', 'master'), bullOff: opts('off', 'wdc', 'pdc') },
      },
    ])
    const html = render(GamePrefs, { props: { settings: { ...defaultSettings, x01FirstTo: 7 } } }).body
    for (const label of ['New game defaults', '701', 'master', 'Lobby order', 'Bull off · PDC', '>7<']) expect(html).toContain(label)
    gameModes.set([])
  })
})

describe('Boards empty state', () => {
  it('links to the bridge install guide and offers the keypad instead', () => {
    const html = render(BoardsEmpty, { props: { onpair: () => {} } }).body
    expect(html).toContain('Connect your first board')
    expect(html).toContain('href="https://github.com/W3D3/dartcade/blob/main/GETTING_STARTED.md#2-install-the-bridge"')
    expect(html).toContain('No Autodarts board?')
  })
})
