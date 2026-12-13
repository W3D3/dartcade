import { describe, it, expect } from 'vitest'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { LabelledSample } from '../db/dartSamples.js'
import { VisionPairing, type VisionPart } from './visionPairing.js'
import { stationLabel, VisionDataset, type TarEntry, type VisionExportSample } from './visionDataset.js'
import { visionPart } from '../test/visionSamples.js'

// The export's round trip (fixtures/vision-export/README.md): parts.json is what the bridge sends,
// written by its samples_export_test.go; this writes dataset/ from it, which that test opens with
// dartcade-vision's reader. UPDATE_VISION_FIXTURE=1 rewrites dataset/.
const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '../../../fixtures/vision-export')

type Final = LabelledSample['final']

function exported(
  parts: VisionPart[],
  finals: Record<number, Final>,
  visits: Record<number, string> = {},
  boardId = 'b1',
): VisionExportSample[] {
  const pairing = new VisionPairing()
  const out: VisionExportSample[] = []
  for (const seq of [...new Set(parts.map(p => p.source_seq))]) {
    pairing.addDart(boardId, { sourceSeq: seq, bridgeEventId: `ev${seq}`, bmVersion: null })
    for (const part of parts.filter(p => p.source_seq === seq)) {
      const s = pairing.addPart(boardId, part)
      if (!s?.vision) continue
      const final = finals[seq] ?? null
      out.push({
        id: String(seq),
        boardId,
        source: 'cameras',
        bmVersion: null,
        capturedAt: new Date(s.vision.at),
        autodarts: { segment: s.vision.detected.segment, coords: { x: s.vision.detected.tip.X, y: s.vision.detected.tip.Y } },
        final,
        label: final?.corrected ? (final.coords ? 'corrected_spot' : 'corrected_segment') : 'autodarts',
        vision: s.vision,
        visitId: visits[seq] ?? 'v1',
        frames: [
          ...s.before.map((image, cam) => ({ phase: 'before' as const, cam, image })),
          ...s.after.map((image, cam) => ({ phase: 'after' as const, cam, image })),
        ],
      })
    }
  }
  return out
}

const write = (samples: VisionExportSample[]): TarEntry[] => {
  const ds = new VisionDataset(new Date('2026-12-14T00:00:00Z'))
  return [...samples.flatMap(s => ds.entries(s)), ...ds.finish()]
}

function filesIn(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(e => e.isFile())
    .map(e => relative(dir, join(e.parentPath, e.name)))
    .sort()
}

describe('VisionDataset', () => {
  it('labels a dart by its correction, and one nobody corrected only weakly', () => {
    expect(stationLabel(null)).toBeUndefined()
    expect(stationLabel({ segment: 'T20', coords: { x: 0, y: 0.6 }, corrected: false })).toEqual({
      kind: 'unconfirmed',
      segment: 'T20',
      tip: { X: 0, Y: 0.6 },
    })
    expect(stationLabel({ segment: 'Miss', coords: null, corrected: false })).toEqual({ kind: 'unconfirmed', segment: 'Miss' })
    expect(stationLabel({ segment: 'T20', coords: { x: 0.01, y: 0.61 }, corrected: true })).toEqual({
      kind: 'tip',
      tip: { X: 0.01, Y: 0.61 },
      segment: 'T20',
    })
    expect(stationLabel({ segment: 'S5', coords: null, corrected: true })).toEqual({ kind: 'segment', segment: 'S5' })
    expect(stationLabel({ segment: 'Miss', coords: { x: 1.2, y: 0 }, corrected: true })).toEqual({ kind: 'miss', segment: 'Miss' })
  })

  it("leaves out a visit whose first dart isn't in the export, and keeps each board apart", () => {
    const parts = [visionPart(20, 0, 1, 1), visionPart(21, 0, 1, 0), visionPart(22, 0, 1, 1)]
    const entries = write(exported(parts, {}, { 20: 'old', 21: 'v2', 22: 'v2' }))
    const records = entries
      .filter(e => e.name.endsWith('record.json'))
      .map(e => JSON.parse(e.body.toString()) as { id: string; index: number })
    expect(records.map(r => r.index)).toEqual([0, 1])
    expect(records.map(r => r.id)).toEqual(['20261213-201504-0001', '20261213-201504-0002'])
    expect(write(exported([visionPart(1, 0, 1)], {}, {}, 'b2')).map(e => e.name)).toContain('vision-b2/dataset.json')
  })

  it('writes the checked-in dataset from the bridge’s parts', () => {
    const parts = JSON.parse(readFileSync(join(FIXTURE, 'parts.json'), 'utf8')) as VisionPart[]
    const entries = write(
      exported(parts, {
        10: { segment: 'T20', coords: { x: 0, y: 0.61 }, corrected: true },
        11: { segment: 'S1', coords: { x: 0.15, y: 0.4 }, corrected: false },
        12: { segment: 'Miss', coords: null, corrected: true },
      }),
    )
    const dir = join(FIXTURE, 'dataset')
    if (process.env.UPDATE_VISION_FIXTURE === '1') {
      for (const e of entries) {
        mkdirSync(dirname(join(dir, e.name)), { recursive: true })
        writeFileSync(join(dir, e.name), e.body)
      }
    }
    expect(filesIn(dir)).toEqual(entries.map(e => e.name).sort())
    for (const e of entries) expect(readFileSync(join(dir, e.name)).equals(e.body), e.name).toBe(true)
  })
})
