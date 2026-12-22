// The Friends drawer is chat's home: a chat button per friend with that DM's unread count, the
// thread opening over the list and Back returning to it, Open all chats as the way to the Chats
// page, and the unread total on the Friends button. Without friends chat none of it shows.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'
import { writable } from 'svelte/store'
import type { ChatSummary } from '$lib/api'

const user = (id: string) => ({ id, name: id, avatar: { kind: 'none' as const } })
const friend = (id: string) => ({
  ...user(id),
  friendsSince: new Date().toISOString(),
  status: { kind: 'online' },
  inYourLobby: false,
  invited: false,
})
const dm = (id: string, peer: string, unread: number): ChatSummary => ({
  id,
  kind: 'dm',
  title: peer,
  peer: user(peer),
  lobbyId: null,
  gameId: null,
  last: null,
  unread,
  muted: false,
  members: null,
  peerReadId: null,
  canSend: true,
})

const chatOn = vi.hoisted(() => ({ store: null as unknown as import('svelte/store').Writable<boolean> }))
vi.mock('$lib/flags', async () => {
  const { readable, writable: w } = await import('svelte/store')
  chatOn.store = w(true)
  return { flag: (key: string) => (key === 'chat.friends.enabled' ? chatOn.store : readable(false)), flagsLoaded: readable(true) }
})
vi.mock('svelte-spa-router', () => ({ location: writable('/'), push: vi.fn() }))
const puts = vi.hoisted(() => [] as string[])
vi.mock('$lib/api', () => ({
  api: {
    GET: (path: string) => Promise.resolve(path === '/api/chat/blocks' ? { data: { users: [] } } : { data: { messages: [], more: false } }),
    POST: () => Promise.resolve({ response: { ok: true, status: 204 } }),
    PUT: (path: string, o: { params: { path: { userId: string } } }) => {
      puts.push(path)
      return Promise.resolve({ data: dm('c-new', o.params.path.userId, 0) })
    },
  },
}))
vi.mock('$lib/lobby/sockets', async () => {
  const { readable } = await import('svelte/store')
  return {
    me: readable({ friends: { friends: [friend('lena'), friend('max')], incoming: [], outgoing: [] }, lobby: null, invites: [] }),
  }
})
vi.mock('$lib/components/lobby/PopoverMenu.svelte', () => import('./fixtures/Empty.svelte'))
vi.mock('$lib/components/progress/ProfilePopover.svelte', () => import('./fixtures/Children.svelte'))

const { chat } = await import('$lib/chat/store.svelte')
const { drawerChatId, friendsDrawerTab } = await import('$lib/friends/drawer')
const FriendsDrawer = (await import('$lib/components/friends/FriendsDrawer.svelte')).default
const FriendsButton = (await import('$lib/components/friends/FriendsButton.svelte')).default

const chatButton = (name: string) => document.querySelector<HTMLButtonElement>(`button[title="Chat with ${name}"]`)
let app: ReturnType<typeof mount> | undefined
beforeEach(() => {
  chatOn.store.set(true)
  chat.chats = [dm('c1', 'lena', 2)]
})
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  chat.reset()
  drawerChatId.set(null)
  friendsDrawerTab.set('friends')
  puts.length = 0
})

it("gives each friend a chat button with that DM's unread count", () => {
  app = mount(FriendsDrawer, { target: document.body })
  flushSync()
  expect(chatButton('lena')?.getAttribute('aria-label')).toBe('Chat with lena, 2 unread')
  expect(chatButton('lena')?.textContent.trim()).toBe('2')
  expect(chatButton('max')?.getAttribute('aria-label')).toBe('Chat with max')
})

it('opens the chat over the list, and Back returns to the list with focus on the chat button', async () => {
  app = mount(FriendsDrawer, { target: document.body })
  flushSync()
  chatButton('lena')!.click()
  await vi.waitFor(() => expect(document.querySelector('[data-chat-thread] section[aria-label="Chat with lena"]')).not.toBeNull())
  // The list stays mounted (its scroll kept), out of reach while the chat covers it
  expect(chatButton('lena')?.closest('[inert]')).not.toBeNull()
  document.querySelector<HTMLButtonElement>('button[aria-label="Back to friends"]')!.click()
  await tick()
  await vi.waitFor(() => expect(document.querySelector('[data-chat-thread]')).toBeNull())
  expect(document.activeElement).toBe(chatButton('lena'))
  expect(chatButton('lena')?.closest('[inert]')).toBeNull()
})

it('starts the DM with a friend who has none yet', async () => {
  app = mount(FriendsDrawer, { target: document.body })
  flushSync()
  chatButton('max')!.click()
  await vi.waitFor(() => expect(document.querySelector('section[aria-label="Chat with max"]')).not.toBeNull())
  expect(puts).toEqual(['/api/chat/dm/{userId}'])
})

it('reaches the Chats page only through Open all chats on the Chats tab', () => {
  app = mount(FriendsDrawer, { target: document.body })
  flushSync()
  expect(document.querySelector('a[href="#/chat"]')).toBeNull()
  document.querySelector<HTMLButtonElement>('[role="tab"]:nth-child(2)')!.click()
  flushSync()
  expect(document.querySelector('a[href="#/chat"]')?.textContent).toContain('Open all chats')
})

it('shows no chat button, tab or unread count without friends chat', () => {
  chatOn.store.set(false)
  app = mount(FriendsDrawer, { target: document.body })
  flushSync()
  expect(chatButton('lena')).toBeNull()
  expect(document.querySelector('[role="tablist"]')).toBeNull()
})

it('puts the unread total on the Friends button', () => {
  chat.chats = [dm('c1', 'lena', 2), dm('c2', 'max', 1)]
  app = mount(FriendsButton, { target: document.body })
  flushSync()
  const button = document.querySelector('button[title="Friends"]')!
  expect(button.getAttribute('aria-label')).toBe('Friends: 2 online, 0 friend requests, 3 unread chats')
  expect(button.textContent.trim()).toBe('3')
  chatOn.store.set(false)
  flushSync()
  expect(button.textContent.trim()).toBe('')
})
