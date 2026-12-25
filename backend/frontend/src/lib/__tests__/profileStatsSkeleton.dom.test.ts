import { describe, it, expect, afterEach, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'

const get = vi.fn()
vi.mock('$lib/api', () => ({ api: { GET: (...a: unknown[]) => get(...a) } }))
vi.mock('$lib/flags', async () => {
  const { readable } = await import('svelte/store')
  return { flag: () => readable(false) }
})

import ProfileStats from '../components/progress/ProfileStats.svelte'

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('ProfileStats loading', () => {
  it('holds the cards place with a skeleton while loading, then shows the cards', async () => {
    vi.useFakeTimers()
    let done!: (v: unknown) => void
    get.mockReturnValue(new Promise(r => (done = r)))
    app = mount(ProfileStats, { target: document.body, props: { userId: 'u1', self: false } })
    flushSync()
    expect(document.body.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(document.body.querySelector('[aria-label="Game stats"]')).toBeNull()

    done({ data: { modes: [{ mode: 'x01', games: 3, tiles: [] }] } })
    await vi.advanceTimersByTimeAsync(1000)
    flushSync()
    expect(document.body.querySelector('[aria-busy="true"]')).toBeNull()
    expect(document.body.querySelector('[aria-label="Game stats"]')).not.toBeNull()
  })
})
