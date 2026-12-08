import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { readable, writable } from 'svelte/store'
import type { ChatSummary } from '$lib/api'

vi.mock('$lib/flags', () => ({ flag: () => readable(true) }))
vi.mock('svelte-spa-router', () => ({ location: writable('/') }))

const { chat } = await import('$lib/chat/store.svelte')
const ChatsButton = (await import('$lib/components/chat/ChatsButton.svelte')).default

const row = (id: string, unread: number, muted = false) => ({ id, unread, muted }) as ChatSummary

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  document.body.innerHTML = ''
  chat.reset()
})

it('shows the unread count in red, leaving muted chats out, and says it in its label', () => {
  chat.chats = [row('a', 2), row('b', 4, true), row('c', 1)]
  app = mount(ChatsButton, { target: document.body })
  flushSync()
  const link = document.querySelector('a[title="Chats"]')!
  expect(link.getAttribute('aria-label')).toBe('Chats: 3 unread')
  expect(link.textContent.trim()).toBe('3')
  chat.chats = [row('a', 0)]
  flushSync()
  expect(link.getAttribute('aria-label')).toBe('Chats')
  expect(link.textContent.trim()).toBe('')
})
