import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OnePlay, RING_MS, type OnePlayView } from '$lib/dungeon/art/playback'

describe('OnePlay', () => {
  let views: OnePlayView[]
  let n: number
  const revoked: string[] = []
  const make = (opts: { gif?: boolean; reduced?: boolean; fail?: boolean } = {}) =>
    new OnePlay({
      still: 'still.png',
      gif:
        opts.gif === false
          ? null
          : {
              ms: 900,
              url: () => (opts.fail ? Promise.reject(new Error('gone')) : Promise.resolve(`blob:${++n}`)),
              revoke: u => revoked.push(u),
            },
      reduced: () => opts.reduced ?? false,
      show: v => views.push(v),
    })
  const src = () => views.at(-1)?.src
  const settle = () => vi.advanceTimersByTimeAsync(0)

  beforeEach(() => {
    vi.useFakeTimers()
    views = []
    n = 0
    revoked.length = 0
  })
  afterEach(() => vi.useRealTimers())

  it('plays the GIF for exactly one play, then rests on the still', async () => {
    const play = make()
    play.trigger()
    await settle()
    expect(src()).toBe('blob:1')
    await vi.advanceTimersByTimeAsync(899)
    expect(src()).toBe('blob:1')
    await vi.advanceTimersByTimeAsync(1)
    expect(views.at(-1)).toEqual({ src: 'still.png', ring: false })
    expect(revoked).toEqual(['blob:1'])
    await vi.advanceTimersByTimeAsync(5000)
    expect(views.filter(v => v.src !== 'still.png')).toHaveLength(1)
  })

  it('starts over from the first frame on a second trigger, with a new resource each time', async () => {
    const play = make()
    play.trigger()
    await settle()
    await vi.advanceTimersByTimeAsync(400)
    play.trigger()
    await settle()
    expect(src()).toBe('blob:2')
    expect(revoked).toContain('blob:1')
    await vi.advanceTimersByTimeAsync(899)
    expect(src()).toBe('blob:2')
    await vi.advanceTimersByTimeAsync(1)
    expect(src()).toBe('still.png')
  })

  it('shows a ring instead with reduced motion, and for a still image', async () => {
    for (const play of [make({ reduced: true }), make({ gif: false })]) {
      views = []
      play.trigger()
      expect(views.at(-1)).toEqual({ src: 'still.png', ring: true })
      await vi.advanceTimersByTimeAsync(RING_MS)
      expect(views.at(-1)).toEqual({ src: 'still.png', ring: false })
    }
    expect(n).toBe(0)
  })

  it('falls back to the ring when the GIF cannot be loaded', async () => {
    const play = make({ fail: true })
    play.trigger()
    await settle()
    expect(views.at(-1)).toEqual({ src: 'still.png', ring: true })
  })

  it('shows nothing after it is destroyed mid-load', async () => {
    const play = make()
    play.trigger()
    play.destroy()
    await settle()
    expect(views.some(v => v.src.startsWith('blob:'))).toBe(false)
    expect(revoked).toEqual(['blob:1'])
  })
})
