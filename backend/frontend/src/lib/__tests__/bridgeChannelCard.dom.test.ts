import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'
import type { Board } from '$lib/api'

const PATCH = vi.fn()
vi.mock('$lib/api', () => ({ api: { PATCH } }))

const Card = (await import('$lib/components/boards/BridgeChannelCard.svelte')).default

const board = (bridgeChannel: Board['bridgeChannel'], earlyAccess = false) =>
  ({ id: 'board-1', bridgeChannel, bridgeUpdate: { available: null, updatable: true, earlyAccess } }) as Board

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

const toggle = () => document.querySelector('[aria-labelledby="board-bridge-channel"]') as HTMLButtonElement
const note = () => document.querySelector('[role="note"]')?.textContent ?? null

it('shows a stable board unticked and without the warning, and switches it to early access', async () => {
  PATCH.mockResolvedValue({ data: { channel: 'early' } })
  const onchanged = vi.fn()
  app = mount(Card, { target: document.body, props: { board: board('stable'), onchanged } })
  flushSync()
  expect(toggle().getAttribute('aria-checked')).toBe('false')
  expect(note()).toBeNull()

  toggle().click()
  for (let i = 0; i < 3; i++) await tick()
  expect(PATCH).toHaveBeenCalledWith('/api/boards/{id}/bridge-channel', {
    params: { path: { id: 'board-1' } },
    body: { channel: 'early' },
  })
  expect(onchanged).toHaveBeenCalled()
})

it('warns an early access board in plain words, and tells it how to get back', () => {
  app = mount(Card, { target: document.body, props: { board: board('early'), onchanged: vi.fn() } })
  flushSync()
  expect(toggle().getAttribute('aria-checked')).toBe('true')
  expect(note()).toContain('may break dart detection')
  expect(note()).toContain('switch back to Stable')
})

it('keeps the warning on a stable board still running an early access build', () => {
  app = mount(Card, { target: document.body, props: { board: board('stable', true), onchanged: vi.fn() } })
  flushSync()
  expect(note()).toContain('keeps its version until Stable catches up')
})
