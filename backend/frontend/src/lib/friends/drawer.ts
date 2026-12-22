// The Friends drawer (Friends-Drawer, Tablet-Friends-Drawer boards): opened by the Friends button
// in the side nav or rail, beside it. Phones have no drawer; their Friends tab is the page.
import { derived, toStore, writable } from 'svelte/store'
import { location } from 'svelte-spa-router'
import { friendsEntry } from '$lib/nav'
import { me } from '$lib/lobby/sockets'
import { chat } from '$lib/chat/store.svelte'
import { flag } from '$lib/flags'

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

const chatOn = flag('chat.friends.enabled')
const chatUnread = toStore(() => chat.unread)

/** What the Friends button and rail item share: the label and badge, and whether the drawer or the page is open. */
export const friendsNav = derived([me, friendsDrawerOpen, location, chatOn, chatUnread], ([$me, open, loc, $chatOn, unread]) => ({
  entry: friendsEntry($me?.friends ?? null, $chatOn ? unread : 0),
  active: open || loc === '/friends',
}))

/** The DM with a friend, if you have one yet (its unread count is the badge on their row). */
export const dmWith = (userId: string) => chat.chats.find(c => c.kind === 'dm' && c.peer?.id === userId)

/** Opens the drawer on the DM with a friend, making it first if needed; the server's reason when it refused. */
export async function openDrawerChat(userId: string): Promise<string | null> {
  let id = dmWith(userId)?.id
  if (!id) {
    const r = await chat.openDm(userId)
    if ('error' in r) return r.error
    id = r.chat.id
  }
  friendsDrawerOpen.set(true)
  drawerChatId.set(id)
  return null
}
