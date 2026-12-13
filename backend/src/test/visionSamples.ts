// A camera board's vision.sample part, for the training-data tests.
import type { VisionPart } from '../detection/visionPairing.js'

export function visionPart(sourceSeq: number, cam: number, cameras = 2, index = 0): VisionPart {
  return {
    source_seq: sourceSeq,
    index,
    at: '2026-12-13T20:15:04.250Z',
    cam,
    cameras,
    camera: {
      input: `/dev/video${cam}`,
      crop: { x: 100 + cam, y: 20, width: 8, height: 6 },
      homography: [300, 0, 640, 0, 300, 360, 0, 0, 1],
      before: Buffer.from(`before-${sourceSeq}-${cam}`).toString('base64'),
      after: Buffer.from(`after-${sourceSeq}-${cam}`).toString('base64'),
    },
    rings: { bull50: 0.037, bull25: 0.094, single: 0.582, treble: 0.629, outer: 0.953 },
    detected: { tip: { X: 0, Y: 0.6 }, segment: 'T20', sightings: [{ cam, tip: { X: 0, Y: 0.6 }, pixel: { X: 4, Y: 3 } }] },
    versions: { bridge: '0.21.0', vision: 'v0.1.1' },
  }
}
