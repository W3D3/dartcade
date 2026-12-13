// Camera boards' samples as dartcade-vision datasets: the layout its station records and its
// benchmark (src/bin/bench.rs) and Go reader (station.OpenDataset) read, one directory per board.
// The format is described in docs/vision-dataset.md.
// Design: docs/superpowers/specs/2026-12-13-vision-training-export.md
import type { LabelledSample } from '../db/dartSamples.js'
import type { VisionMeta } from './visionPairing.js'

export type VisionExportSample = LabelledSample & {
  vision: VisionMeta
  visitId: string
  frames: { phase: 'before' | 'after'; cam: number; image: Buffer }[]
}

export type TarEntry = { name: string; body: Buffer }

type Tip = { X: number; Y: number }

/** The station's label (Label in go/station/dataset.go); none for a dart outside a game. */
export type StationLabel =
  | { kind: 'tip'; tip: Tip; segment: string }
  | { kind: 'segment'; segment: string }
  | { kind: 'miss'; segment: 'Miss' }
  | { kind: 'unconfirmed'; segment: string; tip?: Tip }

/**
 * A corrected dart's label is where the player put it. One nobody corrected is probably right, but
 * it is the detector's own answer: a strict label would grade the detector against itself, so it
 * gets the weak kind `unconfirmed`, which the benchmark doesn't score and a training run may trust.
 */
export function stationLabel(final: LabelledSample['final']): StationLabel | undefined {
  if (!final) return undefined
  if (!final.corrected)
    return { kind: 'unconfirmed', segment: final.segment, ...(final.coords && { tip: { X: final.coords.x, Y: final.coords.y } }) }
  if (final.segment === 'Miss') return { kind: 'miss', segment: 'Miss' }
  if (final.coords) return { kind: 'tip', tip: { X: final.coords.x, Y: final.coords.y }, segment: final.segment }
  return { kind: 'segment', segment: final.segment }
}

const json = (v: unknown) => Buffer.from(`${JSON.stringify(v, null, 2)}\n`)

// The station's ids: the benchmark sorts by them and reads the time from the first 15 characters
const recordId = (at: string, n: number) =>
  `${at.slice(0, 10).replaceAll('-', '')}-${at.slice(11, 19).replaceAll(':', '')}-${String(n).padStart(4, '0')}`

type Board = { records: number; visits: Set<string>; lines: string[] }

/**
 * Writes samples, oldest first, as tar entries. A dart whose visit's first dart isn't in the export
 * is left out: the benchmark takes a visit's empty board from its first dart's before frames.
 */
export class VisionDataset {
  private boards = new Map<string, Board>()

  constructor(private now: Date) {}

  entries(s: VisionExportSample): TarEntry[] {
    const board = this.board(s.boardId)
    if (s.vision.index === 0) board.visits.add(s.visitId)
    else if (!board.visits.has(s.visitId)) return []
    const id = recordId(new Date(s.vision.at).toISOString(), ++board.records)
    const dir = `vision-${s.boardId}/${id}`
    const { vision: v } = s
    const record = {
      id,
      at: v.at,
      index: v.index,
      homographies: v.cameras.map(c => c.homography),
      rings: v.rings,
      detected: {
        tip: v.detected.tip,
        segment: v.detected.segment,
        sightings: v.detected.sightings.map(st => ({ Cam: st.cam, Tip: st.tip, Pixel: st.pixel, Area: 0 })),
      },
      label: stationLabel(s.final),
    }
    board.lines.push(
      JSON.stringify({
        id,
        sampleId: s.id,
        visitId: s.visitId,
        game: s.final,
        cameras: v.cameras.map(({ input, crop }) => ({ input, crop })),
        calibratedAt: v.calibrated_at ?? null,
        versions: v.versions,
      }),
    )
    return [
      ...s.frames.map(f => ({ name: `${dir}/${f.phase}-${f.cam}.png`, body: f.image })),
      { name: `${dir}/record.json`, body: json(record) },
    ]
  }

  /** Each board's dataset.json and dartcade.jsonl, once every sample is written. */
  finish(): TarEntry[] {
    return [...this.boards].flatMap(([boardId, b]) => [
      {
        name: `vision-${boardId}/dataset.json`,
        body: json({ format: 1, source: "Exported from dartcade's dart samples", created: this.now.toISOString() }),
      },
      { name: `vision-${boardId}/dartcade.jsonl`, body: Buffer.from(b.lines.map(l => `${l}\n`).join('')) },
    ])
  }

  private board(boardId: string): Board {
    let b = this.boards.get(boardId)
    if (!b) {
      b = { records: 0, visits: new Set(), lines: [] }
      this.boards.set(boardId, b)
    }
    return b
  }
}
