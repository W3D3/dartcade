import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import PendingLine from '../components/chat/PendingLine.svelte'
import ChatMessageItem from '../components/chat/ChatMessageItem.svelte'
import { Arrivals } from '../chat/arrivals.svelte'
import type { ChatMessage } from '../api'
import type { PendingMessage } from '../chat/view'

let host: HTMLElement | undefined
let app: ReturnType<typeof mount> | undefined

function reduced(on: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: on && q.includes('reduce') }))
}

function render(component: any, props: Record<string, unknown>) {
  host = document.createElement('div')
  document.body.append(host)
  app = mount(component, { target: host, props })
  flushSync()
  return host
}

afterEach(() => {
  if (app) void unmount(app)
  host?.remove()
  app = host = undefined
  vi.unstubAllGlobals()
})

const pending = (change: Partial<PendingMessage> = {}): PendingMessage => ({
  clientId: 'c1',
  text: 'hi',
  failed: false,
  at: '2026-12-13T10:00:00Z',
  ...change,
})
const msg = (id: string, createdAt: string): ChatMessage =>
  ({ id, kind: 'text', body: 'yo', createdAt, sender: { id: 'u2', name: 'Lena', avatar: null } }) as unknown as ChatMessage

describe('pending line', () => {
  it('slides in while sending, shakes once it is refused', () => {
    reduced(false)
    const el = render(PendingLine, { pending: pending(), onretry() {}, ondiscard() {} })
    expect(el.querySelector('.animate-chat-in-mine')).not.toBeNull()
    expect(el.querySelector('.animate-chat-shake')).toBeNull()
    expect(el.textContent).toContain('Sending…')
  })

  it('shows a refused line with the shake and Retry', () => {
    reduced(false)
    const el = render(PendingLine, { pending: pending({ failed: true, error: 'Not sent' }), onretry() {}, ondiscard() {} })
    expect(el.querySelector('.animate-chat-shake')).not.toBeNull()
    expect(el.textContent).toContain('Retry')
  })

  it('has no animation class with reduced motion, and still shows the state', () => {
    reduced(true)
    const el = render(PendingLine, { pending: pending({ failed: true }), onretry() {}, ondiscard() {} })
    expect(el.querySelector('[class*="animate-chat"]')).toBeNull()
    expect(el.textContent).toContain('Retry')
  })
})

describe('arriving line', () => {
  const props = { mine: false, first: true, last: true, myId: 'u1' }

  it('slides in from its side only when fresh', () => {
    reduced(false)
    let el = render(ChatMessageItem, { ...props, message: msg('m1', '2026-12-13T10:00:00Z'), fresh: true })
    expect(el.querySelector('.animate-chat-in-theirs')).not.toBeNull()
    void unmount(app!)
    host!.remove()
    el = render(ChatMessageItem, { ...props, message: msg('m1', '2026-12-13T10:00:00Z') })
    expect(el.querySelector('[class*="animate-chat"]')).toBeNull()
  })

  it('does not replay your own line, which came in as the pending one', () => {
    reduced(false)
    const el = render(ChatMessageItem, { ...props, mine: true, message: msg('m1', '2026-12-13T10:00:00Z'), fresh: true })
    expect(el.querySelector('[class*="animate-chat"]')).toBeNull()
  })

  it('has no animation class with reduced motion', () => {
    reduced(true)
    const el = render(ChatMessageItem, { ...props, message: msg('m1', '2026-12-13T10:00:00Z'), fresh: true })
    expect(el.querySelector('[class*="animate-chat"]')).toBeNull()
  })
})

describe('Arrivals', () => {
  it('counts only lines newer than what the thread loaded with', () => {
    const a = new Arrivals()
    const old = msg('a', '2026-12-13T10:00:00Z')
    expect(a.fresh(old)).toBe(false)
    a.settle([old])
    expect(a.fresh(old)).toBe(false)
    expect(a.fresh(msg('older', '2026-12-12T10:00:00Z'))).toBe(false)
    expect(a.fresh(msg('b', '2026-12-13T10:00:05Z'))).toBe(true)
    a.reset()
    expect(a.fresh(msg('b', '2026-12-13T10:00:05Z'))).toBe(false)
  })
})
