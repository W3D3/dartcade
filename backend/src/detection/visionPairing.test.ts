import { describe, it, expect } from 'vitest'
import { VisionPairing } from './visionPairing.js'
import { visionPart } from '../test/visionSamples.js'

const dart = (sourceSeq: number) => ({ sourceSeq, bridgeEventId: `ev${sourceSeq}`, bmVersion: null })

describe('VisionPairing', () => {
  it("completes a dart once it has its event and every camera's part, in any order", () => {
    const p = new VisionPairing()
    expect(p.addPart('b1', visionPart(14, 1))).toBeNull()
    expect(p.addDart('b1', dart(14))).toBeNull()
    const sample = p.addPart('b1', visionPart(14, 0))
    expect(sample).toMatchObject({ boardId: 'b1', bridgeEventId: 'ev14' })
    expect(sample?.before.map(String)).toEqual(['before-14-0', 'before-14-1'])
    expect(sample?.after.map(String)).toEqual(['after-14-0', 'after-14-1'])
    // The frames live in the stills table, not in the JSON beside them
    expect(sample?.vision?.cameras).toEqual([
      { input: '/dev/video0', crop: { x: 100, y: 20, width: 8, height: 6 }, homography: [300, 0, 640, 0, 300, 360, 0, 0, 1] },
      { input: '/dev/video1', crop: { x: 101, y: 20, width: 8, height: 6 }, homography: [300, 0, 640, 0, 300, 360, 0, 0, 1] },
    ])
    expect(sample?.vision).not.toHaveProperty('source_seq')
    expect(p.addPart('b1', visionPart(14, 1))).toBeNull()
  })

  it('keeps boards and darts apart, and forgets the oldest dart past three', () => {
    const p = new VisionPairing()
    p.addDart('b1', dart(1))
    p.addPart('b2', visionPart(1, 0, 1))
    for (const seq of [2, 3, 4]) p.addDart('b1', dart(seq))
    expect(p.addPart('b1', visionPart(1, 0, 1))).toBeNull()
    expect(p.addPart('b1', visionPart(4, 0, 1))).toMatchObject({ bridgeEventId: 'ev4' })
  })

  it('forgets a board whose bridge went away', () => {
    const p = new VisionPairing()
    p.addDart('b1', dart(5))
    p.clear('b1')
    expect(p.addPart('b1', visionPart(5, 0, 1))).toBeNull()
  })
})
