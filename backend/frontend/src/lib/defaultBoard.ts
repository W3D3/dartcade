// Your default board (Boards page): a new lobby seats you at it while it is online and yours or
// shared with you (LobbyService.loadJoiner on the server). An account setting (gameSettings.ts defaultBoard).
import { derived } from 'svelte/store'
import { accountSettings, writeThrough } from '$lib/accountSettings'
import { loadSettings, saveSettings } from '$lib/gameSettings'
import { deviceStore } from '$lib/storage'

/** The default board's id once the account's settings loaded, else this device's; null: none */
export const defaultBoard = derived(accountSettings, a => (a ?? loadSettings(deviceStore())).defaultBoard)

/** Makes the board the default, or clears it (null), on this device and the account. */
export function setDefaultBoard(id: string | null): void {
  const s = { ...loadSettings(deviceStore()), defaultBoard: id }
  saveSettings(deviceStore(), s)
  writeThrough(s)
}
