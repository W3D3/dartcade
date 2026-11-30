import { describe, it, expect, vi, afterEach } from 'vitest'
import { pollWhileVisible } from '../pollWhileVisible'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const setHidden = (hidden: boolean) => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden)
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('pollWhileVisible', () => {
  it('runs on the interval while visible, stops while hidden, and runs at once when shown again', () => {
    vi.useFakeTimers()
    const fn = vi.fn()
    const stop = pollWhileVisible(fn, 1000)
    vi.advanceTimersByTime(2500)
    expect(fn).toHaveBeenCalledTimes(2)
    setHidden(true)
    vi.advanceTimersByTime(5000)
    expect(fn).toHaveBeenCalledTimes(2)
    setHidden(false)
    expect(fn).toHaveBeenCalledTimes(3)
    vi.advanceTimersByTime(1000)
    expect(fn).toHaveBeenCalledTimes(4)
    stop()
    vi.advanceTimersByTime(5000)
    expect(fn).toHaveBeenCalledTimes(4)
  })
})
