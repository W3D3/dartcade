import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { get, readable, writable } from 'svelte/store'
import type { ChatMessage, ChatSummary } from '$lib/api'

const flags = vi.hoisted(() => ({ on: new Map<string, import('svelte/store').Writable<boolean>>() }))
vi.mock('$lib/flags', async () => {
  const { writable: w } = await import('svelte/store')
  const of = (key: string) => {
    if (!flags.on.has(key)) flags.on.set(key, w(false))
    return flags.on.get(key)!
  }
  return { flag: of, flagsLoaded: w(true), numberFlag: () => w(null) }
})
vi.mock('svelte-spa-router', () => ({ location: writable('/'), push: vi.fn() }))
vi.mock('$lib/api', () => ({ api: { GET: () => Promise.resolve({ data: null }), PATCH: () => Promise.resolve({}) } }))
vi.mock('$lib/auth', () => ({
  currentUser: Object.assign(
    writable({
      id: 'u1',
      chatMessages: true,
      invisible: false,
      showLastOnline: 'friends',
      friendsVisibility: 'friends',
      discoverable: true,
    }),
    { refresh: vi.fn() },
  ),
}))
const pushes = vi.hoisted(() => ({ store: null as unknown as import('svelte/store').Writable<unknown> }))
vi.mock('$lib/lobby/sockets', async () => {
  const { readable: r, writable: w } = await import('svelte/store')
  pushes.store = w(null)
  return { me: Object.assign(r(null), { chat: pushes.store }), pendingInvites: () => 0 }
})
vi.mock('$lib/progress/store', () => ({ progress: readable(null) }))
vi.mock('$lib/components/lobby/PopoverMenu.svelte', () => import('./fixtures/Children.svelte'))

const { chat } = await import('$lib/chat/store.svelte')
const { navState } = await import('$lib/navState')
const ChatsButton = (await import('$lib/components/chat/ChatsButton.svelte')).default
const ChatHost = (await import('$lib/components/chat/ChatHost.svelte')).default
const FriendMenu = (await import('$lib/components/friends/FriendMenu.svelte')).default
const FriendsPrivacyCard = (await import('$lib/components/settings/FriendsPrivacyCard.svelte')).default

const set = (friends: boolean, ingame: boolean) => {
  flags.on.get('chat.friends.enabled')!.set(friends)
  flags.on.get('chat.ingame.enabled')!.set(ingame)
  flushSync()
}

let app: ReturnType<typeof mount> | undefined
beforeEach(() => {
  for (const key of ['chat.friends.enabled', 'chat.ingame.enabled']) flags.on.set(key, flags.on.get(key) ?? writable(false))
  set(false, false)
})
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  chat.reset()
  vi.restoreAllMocks()
})

it('shows the Chats button and its badge only with friends chat', () => {
  chat.chats = [{ id: 'a', unread: 2, muted: false } as ChatSummary]
  app = mount(ChatsButton, { target: document.body })
  flushSync()
  expect(document.querySelector('a[title="Chats"]')).toBeNull()
  set(false, true)
  expect(document.querySelector('a[title="Chats"]')).toBeNull()
  expect(get(navState).chats).toBeNull()
  set(true, false)
  expect(document.querySelector('a[title="Chats"]')?.getAttribute('aria-label')).toBe('Chats: 2 unread')
  expect(get(navState).chats).toBe(2)
})

it("offers Message on a friend's row only with friends chat", () => {
  app = mount(FriendMenu, { target: document.body, props: { name: 'Lena', id: 'f1', onremove: () => {} } })
  flushSync()
  set(false, true)
  expect(document.body.textContent).not.toContain('Message')
  set(true, false)
  expect(document.body.textContent).toContain('Message')
})

it('keeps the message switch to friends chat and the blocked list to either flag', () => {
  chat.blocked = [{ id: 'b1', name: 'Troll' }] as typeof chat.blocked
  app = mount(FriendsPrivacyCard, { target: document.body })
  flushSync()
  expect(document.getElementById('privacy-chat')).toBeNull()
  expect(document.body.textContent).not.toContain('Blocked in chat')
  set(false, true)
  expect(document.getElementById('privacy-chat')).toBeNull()
  expect(document.body.textContent).toContain('Blocked in chat')
  set(true, false)
  expect(document.getElementById('privacy-chat')).not.toBeNull()
  expect(document.body.textContent).toContain('Blocked in chat')
})

it('starts the chat store with either flag and stops it with neither', () => {
  const start = vi.spyOn(chat, 'start').mockImplementation((id: string) => {
    chat.myId = id
    return Promise.resolve()
  })
  app = mount(ChatHost, { target: document.body })
  flushSync()
  expect(start).not.toHaveBeenCalled()
  set(false, true)
  expect(start).toHaveBeenCalledWith('u1')
  set(true, false)
  expect(chat.myId).toBe('u1')
  set(false, false)
  expect(chat.myId).toBeNull()
  set(true, false)
  expect(start).toHaveBeenCalledTimes(2)
})

it.each([
  { flags: [false, true], kind: 'lobby', to: '#/lobby?panel=chat' },
  { flags: [true, false], kind: 'dm', to: '#/chat/c1' },
  { flags: [true, true], kind: 'lobby', to: '#/lobby?panel=chat' },
  { flags: [true, true], kind: 'dm', to: '#/chat/c1' },
] as const)(
  'toasts a $kind line with friends $flags.0 and in-game $flags.1, its Reply to $to',
  ({ flags: [friends, ingame], kind, to }) => {
    vi.spyOn(chat, 'start').mockImplementation((id: string) => {
      chat.myId = id
      return Promise.resolve()
    })
    window.location.hash = ''
    app = mount(ChatHost, { target: document.body })
    set(friends, ingame)
    chat.chats = [{ id: 'c1', kind, unread: 0, muted: false, last: null } as unknown as ChatSummary]
    const message: ChatMessage = {
      id: '5',
      chatId: 'c1',
      kind: 'text',
      body: 'ready?',
      createdAt: new Date().toISOString(),
      removed: false,
      sender: { id: 'lena', name: 'Lena', avatar: { kind: 'none' } },
    }
    pushes.store.set({ type: 'chat.message', message })
    flushSync()
    const reply = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Reply')
    expect(reply).toBeDefined()
    reply!.click()
    expect(window.location.hash).toBe(to)
  },
)
