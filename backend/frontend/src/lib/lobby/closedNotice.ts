import { writable } from 'svelte/store'

/** Why the lobby screen sent you Home; set before navigating so the notice outlives the page. */
export const lobbyClosedNotice = writable<string | null>(null)

/** The idle-close message the user dismissed; every page mounts its own Layout, so this must outlive the component. */
export const dismissedIdle = writable<unknown>(null)
