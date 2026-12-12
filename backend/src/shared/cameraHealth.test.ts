import { describe, expect, it } from 'vitest'
import { cameraVerdict, healthLine, type CameraReading } from './cameraHealth.js'

const fine: CameraReading = { frameAgeMs: 30, delayMs: 80, unseen: 0, stopped: false, drift: { mm: 0.4, error: null } }

describe('cameraVerdict', () => {
  it.each<[string, Partial<CameraReading>, string]>([
    ['a camera that keeps up and fits', {}, 'ok'],
    ['one not checked yet, on a system that cannot time frames', { drift: null, delayMs: null }, 'ok'],
    ['a stream that ended', { stopped: true }, 'stopped'],
    ['no frame for over 3 s', { frameAgeMs: 3001 }, 'stopped'],
    ['the board 1.6 mm from the calibration', { drift: { mm: 1.6, error: null } }, 'moved'],
    ['edges that could not be fitted', { drift: { mm: null, error: 'no board edges in view' } }, 'moved'],
    ['frames arriving 400 ms late', { delayMs: 400 }, 'behind'],
    ['3 of the last 20 darts unseen', { unseen: 3 }, 'behind'],
    ['a stopped camera that also moved: the worst', { stopped: true, drift: { mm: 9, error: null } }, 'stopped'],
    ['a moved camera that is also late', { delayMs: 900, drift: { mm: 2, error: null } }, 'moved'],
  ])('%s', (_, change, want) => {
    expect(cameraVerdict({ ...fine, ...change })).toBe(want)
  })
})

describe('healthLine', () => {
  it('names the worst problem and the cameras that have it, counted from 1', () => {
    expect(healthLine([{ index: 0, verdict: 'ok' }])).toBe('Cameras OK')
    expect(healthLine([])).toBe('Cameras OK')
    expect(
      healthLine([
        { index: 0, verdict: 'behind' },
        { index: 1, verdict: 'stopped' },
        { index: 2, verdict: 'moved' },
      ]),
    ).toBe('Camera 2 is not responding')
    expect(
      healthLine([
        { index: 0, verdict: 'moved' },
        { index: 1, verdict: 'ok' },
        { index: 2, verdict: 'moved' },
      ]),
    ).toBe('Cameras 1 and 3 may have moved: recalibrate them')
    expect(healthLine([0, 1, 2].map(index => ({ index, verdict: 'behind' as const })))).toBe('Cameras 1, 2 and 3 are running behind')
  })
})
