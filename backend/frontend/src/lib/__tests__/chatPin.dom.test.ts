import { afterEach, describe, expect, it, vi } from 'vitest'
import { pinToBottom } from '../chat/pin'

let resized: () => void = () => {}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('pinToBottom', () => {
  it('keeps following when the lines grow again before a smooth scroll ends', () => {
    vi.useFakeTimers()
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          resized = cb
        }
        observe() {}
        disconnect() {}
      },
    )
    const node = document.createElement('div')
    node.append(document.createElement('div'))
    let height = 1000
    let top = 0
    Object.defineProperty(node, 'scrollHeight', { get: () => height })
    Object.defineProperty(node, 'clientHeight', { value: 300 })
    Object.defineProperty(node, 'scrollTop', { get: () => top })
    const scrollTo = vi.fn()
    node.scrollTo = scrollTo
    pinToBottom(node, { key: 'c1' })

    resized() // opening the chat: instant
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 1000, behavior: 'auto' })
    height = 1200
    resized() // a new line: glides
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 1200, behavior: 'smooth' })
    top = 760 // mid-glide, far from the end: must not unpin
    node.dispatchEvent(new Event('scroll'))
    height = 1500
    resized()
    expect(scrollTo).toHaveBeenCalledTimes(3)
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 1500, behavior: 'smooth' })
    // the first glide's timeout must not end the second one
    vi.advanceTimersByTime(400)
    height = 1800
    resized()
    vi.advanceTimersByTime(300)
    top = 900
    node.dispatchEvent(new Event('scroll'))
    height = 2100
    resized()
    expect(scrollTo).toHaveBeenCalledTimes(5)
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 2100, behavior: 'smooth' })
  })
})
