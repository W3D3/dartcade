import { describe, it, expect } from 'vitest'
import { cameraLine, driftNotice, movedCameras, stripState, toFramePoint, type CameraHealth } from '../vision/calibration.js'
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

describe('the Calibrate page strip', () => {
  const run = (over: Partial<Parameters<typeof stripState>[1]> = {}) => ({ cams: [2], step: 0, fitted: false, calibrated: false, ...over })

  it('marks the current camera, then the ones done in this run, then the ones still to come', () => {
    const three = { cams: [0, 1, 2], step: 1 }
    expect(stripState(1, run(three))).toEqual({ text: 'Click the 20', done: false })
    expect(stripState(0, run(three))).toEqual({ text: 'Calibrated', done: true })
    expect(stripState(2, run(three))).toEqual({ text: 'Next', done: false })
  })

  it('keeps the calibration a camera outside the run already had', () => {
    expect(stripState(0, run())).toEqual({ text: 'Not calibrated', done: false })
    expect(stripState(0, run({ calibrated: true }))).toEqual({ text: 'Calibrated', done: true })
  })

  it('counts a camera fitted in this visit as calibrated', () => {
    expect(stripState(0, run({ fitted: true }))).toEqual({ text: 'Calibrated', done: true })
  })
})
