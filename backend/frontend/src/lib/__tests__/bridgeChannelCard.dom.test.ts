import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'
import type { Board } from '$lib/api'
import { BRIDGE_CHANNELS } from '$shared/bridgeChannels'

const PATCH = vi.fn()
vi.mock('$lib/api', () => ({ api: { PATCH } }))

const Card = (await import('$lib/components/boards/BridgeChannelCard.svelte')).default

const board = (bridgeChannel: string, running: string | null = null) =>
  ({ id: 'board-1', bridgeChannel, bridgeUpdate: { available: null, updatable: true, channel: running } }) as Board

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

async function settle() {
  for (let i = 0; i < 5; i++) await tick()
  flushSync()
}

const trigger = () => document.querySelector<HTMLElement>('[aria-label="Release channel"]')!
const note = () => document.querySelector('[role="note"]')?.textContent ?? null
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))

it.each(BRIDGE_CHANNELS)('shows $label with its description and warning', async channel => {
  app = mount(Card, { target: document.body, props: { board: board(channel.id), onchanged: vi.fn() } })
  await settle()
  expect(trigger().textContent.trim()).toBe(channel.label)
  expect(document.body.textContent).toContain(channel.description)
  expect(note()).toBe(channel.warning)
})

it('picks another channel with the keyboard and saves it', async () => {
  PATCH.mockResolvedValue({ data: { channel: 'early' } })
  const onchanged = vi.fn()
  app = mount(Card, { target: document.body, props: { board: board('stable'), onchanged } })
  await settle()

  trigger().focus()
  key(trigger(), 'ArrowDown')
  await settle()
  const options = [...document.querySelectorAll('[role="option"]')].map(o => o.textContent.trim())
  expect(options).toEqual(BRIDGE_CHANNELS.map(c => c.label))

  // bits-ui keeps the focus on the trigger and moves the highlight from there
  expect(document.activeElement).toBe(trigger())
  key(trigger(), 'ArrowDown')
  await settle()
  const highlighted = document.querySelector('[role="option"][data-highlighted]')?.textContent.trim()
  expect(highlighted).toBe(BRIDGE_CHANNELS[1].label)
  key(trigger(), 'Enter')
  await settle()
  expect(PATCH).toHaveBeenCalledWith('/api/boards/{id}/bridge-channel', {
    params: { path: { id: 'board-1' } },
    body: { channel: 'early' },
  })
  expect(onchanged).toHaveBeenCalled()
})

it('fills the card width on a phone', async () => {
  app = mount(Card, { target: document.body, props: { board: board('stable'), onchanged: vi.fn() } })
  await settle()
  expect(trigger().classList).toContain('w-full')
  expect(trigger().classList).toContain('sm:w-[240px]')
})

it('keeps the warning of the build a board switched back from, and reads a channel no longer listed as the default', async () => {
  app = mount(Card, { target: document.body, props: { board: board('retired', 'early'), onchanged: vi.fn() } })
  await settle()
  expect(trigger().textContent.trim()).toBe(BRIDGE_CHANNELS[0].label)
  expect(note()).toBe(BRIDGE_CHANNELS.find(c => c.id === 'early')?.warning)
})
