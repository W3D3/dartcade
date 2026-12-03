import { describe, it, expect } from 'vitest'
import { defaultSettings, loadSettings, parseSettings, saveSettings, SETTINGS_KEY } from '../gameSettings.js'
import { LEVEL_AVERAGE } from '$shared/botLevels'

const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init))
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe('botLevel setting', () => {
  it('is null until a level was chosen', () => {
    expect(defaultSettings.botLevel).toBeNull()
    expect(parseSettings({}).botLevel).toBeNull()
  })

  it('round-trips through storage', () => {
    const storage = memory()
    saveSettings(storage, { ...defaultSettings, botLevel: 14 })
    expect(loadSettings(storage).botLevel).toBe(14)
  })

  it.each([0, LEVEL_AVERAGE.length + 1, 3.5, '7', {}])('falls back to null for %j', bad => {
    expect(parseSettings({ botLevel: bad }).botLevel).toBeNull()
    expect(loadSettings(memory({ [SETTINGS_KEY]: JSON.stringify({ botLevel: bad }) })).botLevel).toBeNull()
  })
})
