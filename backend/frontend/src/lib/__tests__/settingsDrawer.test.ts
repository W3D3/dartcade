// The in-game settings drawer only offers the options of the game being played (#167).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readable } from 'svelte/store'
import { render } from 'svelte/server'
import SettingsDrawer from '../components/SettingsDrawer.svelte'
import { defaultSettings } from '../gameSettings'

let winSoundsOn = true
vi.mock('../flags', () => ({ flag: (key: string) => readable(key === 'winsounds.enabled' && winSoundsOn) }))
beforeEach(() => {
  winSoundsOn = true
})

const drawer = (gameId: string, scoreBased = false) =>
  render(SettingsDrawer, { props: { settings: { ...defaultSettings }, gameId, scoreBased, onclose: () => {} } }).body
const switches = (html: string) => [...html.matchAll(/id="setting-(\w+)"/g)].map(m => m[1])
const sounds = (html: string) =>
  [...html.matchAll(/role="checkbox"[^>]*>[\s\S]*?<\/button>(?:\s|<!--[^>]*-->)*([^<]+?)\s*</g)].map(m => m[1])

describe('settings drawer rows follow the game', () => {
  it('Around the Clock: only other players’ targets, no bust', () => {
    const html = drawer('atc')
    expect(switches(html)).toEqual(['showMarkers', 'boardView', 'lensZoom'])
    expect(sounds(html)).toEqual(['Hit', 'Treble', 'Miss', 'Player switch', 'Wins'])
  })

  it('X01: checkout, visit sum, chalkboard, score left, bust and the caller', () => {
    const html = drawer('x01', true)
    expect(switches(html)).toEqual(
      expect.arrayContaining(['checkoutSuggestions', 'visitSum', 'chalkboard', 'boardView', 'scoreUpdates', 'lensZoom', 'callerOn']),
    )
    expect(switches(html)).not.toContain('showMarkers')
    expect(sounds(html)).toEqual(['Hit', 'Treble', 'Miss', 'Player switch', 'Bust', 'Wins'])
  })

  // Every game thrown on the board has the correction lens's magnification; minigolf has no corrections
  it('Minigolf: its own display rows, the 3D quality and the ball sound', () => {
    const html = drawer('minigolf')
    expect(switches(html)).toEqual(['aimDial', 'slowMotion', 'boardView', 'minigolfQuality'])
    expect(sounds(html)).toEqual(['Hit', 'Miss', 'Player switch', 'Ball', 'Wins'])
  })

  it('121: checkout suggestions, bust and the caller, no X01 board rows', () => {
    const html = drawer('p121', true)
    expect(switches(html)).toEqual(['checkoutSuggestions', 'boardView', 'lensZoom', 'callerOn', 'callerVoice'])
    expect(sounds(html)).toContain('Bust')
  })

  it('Higher Lower: a lost life sounds as the bust, and the caller', () => {
    const html = drawer('hilo', true)
    expect(switches(html)).toEqual(['boardView', 'lensZoom', 'callerOn', 'callerVoice'])
    expect(sounds(html)).toContain('Bust')
  })

  it('hides the Wins sound while winsounds.enabled is off', () => {
    winSoundsOn = false
    expect(sounds(drawer('x01', true))).toEqual(['Hit', 'Treble', 'Miss', 'Player switch', 'Bust'])
  })

  it('a game it doesn’t know gets no game-specific rows', () => {
    const html = drawer('newgame')
    expect(switches(html)).toEqual(['boardView', 'lensZoom'])
    expect(sounds(html)).not.toContain('Bust')
  })
})
