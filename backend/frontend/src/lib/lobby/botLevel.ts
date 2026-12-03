// The bot level the player added last, preselected the next time they add one: an account setting
// (gameSettings.ts botLevel), one value because every mode shares the 1-20 scale.
import { derived } from 'svelte/store'
import { accountSettings, writeThrough } from '$lib/accountSettings'
import { loadSettings, saveSettings } from '$lib/gameSettings'
import { deviceStore } from '$lib/storage'

/** The account's remembered level once loaded, else this device's; null: never chose one */
export const rememberedBotLevel = derived(accountSettings, a => (a ? a.botLevel : loadSettings(deviceStore()).botLevel))

/** Remembers a level the player chose, on this device and the account. */
export function rememberBotLevel(level: number): void {
  const s = { ...loadSettings(deviceStore()), botLevel: level }
  saveSettings(deviceStore(), s)
  writeThrough(s)
}
