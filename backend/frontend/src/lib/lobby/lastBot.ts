// The bot level and speed the player picked last, preselected the next time they add one: account
// settings (gameSettings.ts botLevel, botSpeed), one level because every mode shares the 1-20 scale.
import { derived } from 'svelte/store'
import { accountSettings, writeThrough } from '$lib/accountSettings'
import { loadSettings, saveSettings } from '$lib/gameSettings'
import { deviceStore } from '$lib/storage'
import type { BotSpeed } from '$shared/botLevels'

/** The account's remembered level and speed once loaded, else this device's; null: never chosen */
export const rememberedBot = derived(accountSettings, a => {
  const s = a ?? loadSettings(deviceStore())
  return { level: s.botLevel, speed: s.botSpeed }
})

/** Remembers the level and speed the player chose, on this device and the account. */
export function rememberBot(level: number, speed: BotSpeed): void {
  const s = { ...loadSettings(deviceStore()), botLevel: level, botSpeed: speed }
  saveSettings(deviceStore(), s)
  writeThrough(s)
}
