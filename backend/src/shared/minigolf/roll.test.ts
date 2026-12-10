import { describe, expect, it } from 'vitest'
import { PLAYBACK, ROLL_DELAY_MS, SLOW_MO, ZOOM_MS, rollMs } from './roll.js'
import type { PathPt } from './types.js'

// A straight roll along y at 10 mm a sample, from `from` to `to`
const path = (from: number, to: number): PathPt[] =>
  Array.from({ length: Math.abs(to - from) / 10 + 1 }, (_, i) => [0, from + Math.sign(to - from) * 10 * i])
const FAR_CUP = [5000, 5000]

describe('rollMs', () => {
  it('is the pause, the zoom and every sample at the playback rate', () => {
    // 60 samples = 59 steps, a second at full speed, slower at PLAYBACK
    expect(rollMs(path(0, 590), [], FAR_CUP)).toBe(Math.ceil(ROLL_DELAY_MS + ZOOM_MS + (59 * 1000) / (60 * PLAYBACK)))
  })

  it('counts the slow motion near the cup and the longest knocked ball', () => {
    const near = rollMs(path(0, 590), [], [0, 600])
    expect(near).toBeGreaterThan(rollMs(path(0, 590), [], FAR_CUP))
    expect(near).toBeLessThanOrEqual(Math.ceil(ROLL_DELAY_MS + ZOOM_MS + (59 * 1000) / (60 * SLOW_MO)))
    expect(rollMs(path(0, 100), [path(0, 590)], FAR_CUP)).toBeGreaterThan(rollMs(path(0, 100), [], FAR_CUP))
  })
})
