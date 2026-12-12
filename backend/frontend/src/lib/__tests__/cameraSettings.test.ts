import { describe, expect, it } from 'vitest'
import { changed, draftOf, fpsChoices, move, rows, toggle, type CameraReport } from '$lib/cameraSettings'

const report: CameraReport = {
  devices: [
    { input: 'a', name: 'Left', calibrated: true },
    { input: 'b', name: 'Top', calibrated: true },
    { input: 'w', name: 'Webcam', calibrated: false },
  ],
  cameras: ['b', 'a'],
  fps: 30,
  lock: true,
  size: '1280x720',
  locks: [{ input: 'a', summary: 'set: exposure' }],
  error: null,
  pending: false,
}

describe('camera settings', () => {
  it('lists the scoring cameras first, in their order, then the others', () => {
    expect(rows(report, draftOf(report)).map(r => [r.input, r.position, r.lock])).toEqual([
      ['b', 0, null],
      ['a', 1, 'set: exposure'],
      ['w', -1, null],
    ])
  })

  it('ticks, unticks and reorders cameras, and only then counts as changed', () => {
    const d = draftOf(report)
    expect(changed(report, d)).toBe(false)
    expect(toggle(d, 'b').cameras).toEqual(['a'])
    expect(toggle(d, 'w').cameras).toEqual(['b', 'a', 'w'])
    const swapped = move(d, 'a', -1)
    expect(swapped.cameras).toEqual(['a', 'b'])
    expect(changed(report, swapped)).toBe(true)
    expect(move(d, 'b', -1)).toBe(d)
    expect(move(d, 'a', 1)).toBe(d)
  })

  it("offers the bridge's own frame rate when it was set by hand", () => {
    expect(fpsChoices(30)).toEqual([15, 20, 25, 30])
    expect(fpsChoices(10)).toEqual([10, 15, 20, 25, 30])
  })

  it('edits an unusual calibration size as the default size', () => {
    expect(draftOf({ ...report, size: '1280x960' }).size).toBe('1280x720')
  })
})
