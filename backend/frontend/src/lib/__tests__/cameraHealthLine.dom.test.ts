import { afterEach, describe, expect, it } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import CameraHealthLine from '../components/boards/CameraHealthLine.svelte'
import type { Board } from '../api'

type Health = NonNullable<Board['cameraHealth']>
type Camera = Health['cameras'][number]

const cam = (index: number, verdict: Camera['verdict']): Camera => ({
  index,
  input: `/dev/video${index}`,
  verdict,
  frameAgeMs: 30,
  delayMs: null,
  darts: 20,
  unseen: 0,
  fitMm: null,
  drift: null,
  stopped: false,
  error: null,
})
const health = (cameras: Camera[], change: Partial<Health> = {}): Health => ({
  receivedAt: '2026-12-12T10:00:00Z',
  fps: 29.5,
  calibratedAt: '2026-12-03T18:00:00Z',
  detectorFailures: 0,
  detectorError: null,
  detectorErrorAt: null,
  cameras,
  ...change,
})

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})
const show = (h: Health) => {
  app = mount(CameraHealthLine, { target: document.body, props: { health: h } })
  flushSync()
  return document.body.textContent.replace(/\s+/g, ' ').trim()
}

describe('CameraHealthLine', () => {
  it('says the cameras are fine, with the frame rate and when they were calibrated', () => {
    expect(show(health([cam(0, 'ok'), cam(1, 'ok')]))).toBe('Cameras OK 29.5 fps · calibrated 3 Dec 2026')
  })

  it('names a camera that moved and the detector failures', () => {
    const text = show(
      health([cam(0, 'ok'), cam(1, 'behind'), cam(2, 'moved')], { calibratedAt: null, detectorFailures: 2, detectorError: 'no blob' }),
    )
    expect(text).toBe('Camera 3 may have moved: recalibrate it 29.5 fps · detector failed 2×')
    expect(document.querySelector('[title="no blob"]')).not.toBeNull()
  })
})
