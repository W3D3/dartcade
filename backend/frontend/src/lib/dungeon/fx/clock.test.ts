import { describe, expect, it, vi } from 'vitest'
import { FxClock, STEP } from './clock'

describe('FxClock', () => {
  it('advances real time scaled by the speed', () => {
    const c = new FxClock()
    const seen: number[] = []
    c.listen(dt => seen.push(dt))
    c.speed = 0.25
    for (let i = 0; i < 4; i++) c.pump(0.1)
    expect(seen).toEqual([0.025, 0.025, 0.025, 0.025])
    expect(c.time).toBeCloseTo(0.1)
    expect(c.frame).toBe(4)
  })

  it('runs a timer after its scaled time, so slow motion delays it', () => {
    const c = new FxClock()
    const fn = vi.fn()
    c.speed = 0.5
    c.after(500, fn)
    c.pump(0.6)
    expect(fn).not.toHaveBeenCalled()
    c.pump(0.5)
    expect(fn).toHaveBeenCalledOnce()
  })

  it('stands still while paused and steps exactly one 1/60 s frame at a time', () => {
    const c = new FxClock()
    const seen: number[] = []
    c.listen(dt => seen.push(dt))
    c.paused = true
    c.pump(1)
    expect(seen).toEqual([])
    c.step()
    c.pump(0)
    c.step()
    c.step()
    c.pump(0)
    expect(seen).toEqual([STEP, STEP, STEP])
    expect(c.frame).toBe(3)
  })

  it('cancels a timer and forgets all of them on reset', () => {
    const c = new FxClock()
    const fn = vi.fn()
    c.after(10, fn)()
    c.after(10, fn)
    c.reset()
    c.pump(1)
    expect(fn).not.toHaveBeenCalled()
    expect(c.idle).toBe(true)
  })
})
