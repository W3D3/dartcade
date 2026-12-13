import { describe, it, expect } from 'vitest'
import {
  autoNext,
  cameraLine,
  driftNotice,
  failed,
  fitAdvice,
  fitQuality,
  fitted,
  jumped,
  movedCameras,
  nextStep,
  nudged,
  placed,
  qualityLine,
  refitted,
  startRun,
  stepState,
  toFramePoint,
  undone,
  type CameraHealth,
} from '../vision/calibration.js'
import type { CameraVerdict } from '$shared/cameraHealth.js'

const cam = { input: '/dev/video0', width: 1280, height: 720, calibrated: true, errorPx: 1.2, errorMm: 0.6, edges: 40, wires: [] }
const health = (verdicts: CameraVerdict[]): CameraHealth => ({
  receivedAt: '2026-12-12T10:00:00Z',
  fps: 30,
  calibratedAt: '2026-12-03T18:20:00Z',
  detectorFailures: 0,
  detectorError: null,
  detectorErrorAt: null,
  cameras: verdicts.map((verdict, index) => ({
    index,
    input: `/dev/video${index}`,
    verdict,
    frameAgeMs: 30,
    delayMs: 80,
    darts: 20,
    unseen: 0,
    fitMm: 0.6,
    drift: null,
    stopped: verdict === 'stopped',
    error: null,
  })),
})

describe('camera health', () => {
  it('lists only the moved cameras', () => {
    expect(movedCameras(health(['ok', 'behind', 'moved', 'stopped']))).toEqual([2])
    expect(movedCameras(null)).toEqual([])
  })
})

describe('the line under a camera', () => {
  it('says the lines sit on the wires unless the camera moved, stopped or was never calibrated', () => {
    expect(cameraLine(cam, 'ok')).toEqual({ text: 'Lines on the wires', ok: true })
    expect(cameraLine(cam, 'behind').ok).toBe(true)
    expect(cameraLine(cam, null).ok).toBe(true)
    expect(cameraLine(cam, 'moved')).toEqual({ text: 'Lines are off · camera may have moved', ok: false })
    expect(cameraLine(cam, 'stopped').ok).toBe(false)
    expect(cameraLine({ ...cam, calibrated: false }, 'ok')).toEqual({ text: 'Not calibrated yet', ok: false })
  })
})

describe('drift notice', () => {
  it('names the moved camera and the calibration day, as the artboard does', () => {
    expect(driftNotice([2], '2026-12-03T18:20:00Z')).toEqual({
      title: 'Camera 3 looks off.',
      text: 'Its lines drifted since 3 Dec, so darts near the wires on that side may be read wrong. Recalibrate camera 3; the others are fine.',
    })
  })

  it('lists several cameras and leaves out an unknown day', () => {
    expect(driftNotice([0, 1, 2], null)).toEqual({
      title: 'Cameras 1, 2 and 3 look off.',
      text: 'Their lines drifted, so darts near the wires on that side may be read wrong. Recalibrate cameras 1, 2 and 3; the others are fine.',
    })
    expect(driftNotice([], null)).toBeNull()
  })
})

describe('a click on a picture, in frame pixels', () => {
  const frame = { width: 1280, height: 720 }

  it('maps through a letterboxed (contain) picture and ignores the bars', () => {
    const box = { width: 640, height: 640 } // scale 0.5, the frame 360 tall with 140 px bars
    expect(toFramePoint({ x: 320, y: 320 }, box, frame, 'contain')).toEqual({ x: 640, y: 360 })
    expect(toFramePoint({ x: 0, y: 140 }, box, frame, 'contain')).toEqual({ x: 0, y: 0 })
    expect(toFramePoint({ x: 320, y: 100 }, box, frame, 'contain')).toBeNull()
  })

  it('maps through a cropped (cover) picture', () => {
    const box = { width: 360, height: 360 } // scale 0.5, the frame 640 wide with 140 px cut off each side
    expect(toFramePoint({ x: 0, y: 0 }, box, frame, 'cover')).toEqual({ x: 280, y: 0 })
    expect(toFramePoint({ x: 180, y: 180 }, box, frame, 'cover')).toEqual({ x: 640, y: 360 })
  })
})

describe('fit quality', () => {
  it('reads good up to half the moved limit, OK up to it, redo past it or without a fit', () => {
    expect(fitQuality(0.6)).toBe('good')
    expect(fitQuality(1.2)).toBe('ok')
    expect(fitQuality(1.51)).toBe('redo')
    expect(fitQuality(null)).toBe('redo')
    expect(qualityLine(0.62)).toBe('Good fit · 0.6 mm')
    expect(fitAdvice(2)).toBe('The lines are off. Tap the middle of the single 20 again.')
  })
})

describe('a calibration run', () => {
  const at = (x: number, y = 100) => ({ x, y })
  const fit = (errorMm: number) => ({ ...cam, errorMm })
  const all = startRun([0, 1, 2])

  it('moves on by itself only after a good fit of the camera on screen', () => {
    const good = fitted(placed(all, 0, at(1)), 0, fit(0.5))
    expect(autoNext(good, 0)).toBe(1)
    expect(autoNext(fitted(placed(all, 0, at(1)), 0, fit(1.2)), 0)).toBeNull()
    // The user jumped elsewhere while it was fitting: stay where they are
    expect(autoNext(jumped(good, 2), 0)).toBeNull()
  })

  it('goes on to the next camera without a fit, wrapping round, then to the check step', () => {
    let run = fitted(placed(all, 0, at(1)), 0, fit(0.5))
    run = jumped(run, 2)
    expect(nextStep(run)).toBe(1)
    run = fitted(placed(jumped(run, 1), 1, at(1)), 1, fit(0.5))
    run = fitted(placed(jumped(run, 2), 2, at(1)), 2, fit(0.5))
    expect(nextStep(run)).toBe('check')
    expect(nextStep(jumped(run, 'check'))).toBeNull()
  })

  it('has no check step for one camera', () => {
    const one = fitted(placed(startRun([2]), 2, at(1)), 2, fit(0.4))
    expect(autoNext(one, 2)).toBeNull()
    expect(jumped(one, 'check').at).toBe(0)
  })

  it('keeps the other cameras and the failed point after a refusal', () => {
    let run = fitted(placed(all, 0, at(1)), 0, fit(0.5))
    run = failed(placed(jumped(run, 1), 1, at(7)), 1, 'No board found')
    expect(run.byCam[0].fit).toEqual(fit(0.5))
    expect(run.byCam[1]).toMatchObject({ busy: false, error: 'No board found', points: [at(7)] })
    expect(stepState(run, 1, true)).toMatchObject({ text: 'Failed · try again', tone: 'warn' })
    // Try again sends the same point without adding it twice
    expect(placed(run, 1, at(7)).byCam[1]).toMatchObject({ error: null, busy: true, points: [at(7)] })
  })

  it('undoes to the previous point of that camera, and not past the first', () => {
    let run = placed(all, 0, at(1))
    expect(undone(run, 0)).toBeNull()
    run = placed(placed(run, 0, at(2)), 0, at(3))
    const back = undone(run, 0)
    expect(back?.point).toEqual(at(2))
    // Calibrating at it again makes it the camera's last point
    expect(placed(back!.run, 0, back!.point).byCam[0].points).toEqual([at(1), at(2)])
  })

  it("takes every camera's refit from Fit board", () => {
    const run = refitted(all, { cameras: [fit(0.3), fit(0.4), fit(1.6)] })
    expect(run.cams.map(c => run.byCam[c].fit?.errorMm)).toEqual([0.3, 0.4, 1.6])
    expect(stepState(run, 2, true)).toEqual({ text: 'Redo · 1.6 mm', short: 'Redo', tone: 'warn' })
  })

  it("names each camera's step", () => {
    const run = placed(all, 0, at(1))
    expect(stepState(run, 0, false)).toMatchObject({ text: 'Finding the wires', tone: 'current' })
    expect(stepState(run, 1, false)).toMatchObject({ text: 'Next', tone: 'idle' })
    expect(stepState(startRun([2]), 0, true)).toMatchObject({ text: 'Calibrated', tone: 'good' })
    expect(stepState(startRun([2]), 0, false)).toMatchObject({ text: 'Not calibrated', tone: 'idle' })
  })
})

describe('moving the marker with the keyboard', () => {
  const frame = { width: 100, height: 50 }
  it('steps by 2, by 20 with Shift, inside the frame, and ignores other keys', () => {
    expect(nudged({ x: 10, y: 10 }, 'ArrowRight', false, frame)).toEqual({ x: 12, y: 10 })
    expect(nudged({ x: 10, y: 10 }, 'ArrowUp', true, frame)).toEqual({ x: 10, y: 0 })
    expect(nudged({ x: 10, y: 10 }, 'Enter', false, frame)).toBeNull()
  })
})
