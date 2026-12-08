// The Friends drawer (Friends-Drawer, Tablet-Friends-Drawer boards): opened by the Friends button
// in the side nav or rail, beside it. Phones have no drawer; their Friends tab is the page.
import { derived, writable } from 'svelte/store'
import { location } from 'svelte-spa-router'
import { friendsEntry } from '$lib/nav'
import { me } from '$lib/lobby/sockets'

export const friendsDrawerOpen = writable(false)
/** The drawer's tab while chat is on (Chat-Drawer), and the chat open inside it (Chat-Drawer-Open). */
export const friendsDrawerTab = writable<'friends' | 'chats'>('friends')
export const drawerChatId = writable<string | null>(null)

// Any navigation (a link in the drawer, Join, the browser's back) closes it. Here rather than in
// the drawer: every page has its own Layout, so the drawer is mounted again on the next page.
location.subscribe(() => {
  friendsDrawerOpen.set(false)
  drawerChatId.set(null)
})

/** What the Friends button and rail item share: the label and badge, and whether the drawer or the page is open. */
export const friendsNav = derived([me, friendsDrawerOpen, location], ([$me, open, loc]) => ({
  entry: friendsEntry($me?.friends ?? null),
  active: open || loc === '/friends',
}))
