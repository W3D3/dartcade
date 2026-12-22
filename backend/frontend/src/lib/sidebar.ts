import { writable } from 'svelte/store'
import { readFlag, writeFlag } from './storage'

// The desktop side nav folded to the tablet's icon rail, remembered on this device. Only desktops
// (xl up) read it: below that the rail is the only nav anyway.
const KEY = 'dartcade.sidebarCollapsed'

export const sidebarCollapsed = writable(readFlag(KEY))
sidebarCollapsed.subscribe(on => writeFlag(KEY, on))
