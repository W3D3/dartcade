// Gathers a camera board's dart: its vision.sample parts, one per camera, and its stored
// dart.detected, matched by the batch seq both carry (source_seq). The parts come after the
// event, but nothing here depends on the order.
// Design: docs/superpowers/specs/2026-12-13-vision-training-export.md
import { z } from 'zod'
import { VisionSampleMessageSchema } from '../schema/zod.js'
import type { PairDart, Sample } from './pairing.js'

const Part = VisionSampleMessageSchema.shape.data
export type VisionPart = z.infer<typeof Part>

/** What dartcade-vision needs besides the frames (dart_samples.vision): a part's, with every camera. */
export const VisionMetaSchema = Part.omit({ cam: true, cameras: true, camera: true, source_seq: true }).extend({
  cameras: z.array(Part.shape.camera.omit({ before: true, after: true })),
})
export type VisionMeta = z.infer<typeof VisionMetaSchema>

/** Darts waiting per board: one needs only its own parts, plus slack for the next dart's. */
const KEEP = 3

type Waiting = { dart?: PairDart; parts: (VisionPart | undefined)[] }

export class VisionPairing {
  private boards = new Map<string, Map<number, Waiting>>()

  addDart(boardId: string, dart: PairDart): Sample | null {
    const w = this.waiting(boardId, dart.sourceSeq)
    w.dart = dart
    return this.complete(boardId, dart.sourceSeq, w)
  }

  addPart(boardId: string, part: VisionPart): Sample | null {
    const w = this.waiting(boardId, part.source_seq)
    w.parts[part.cam] = part
    return this.complete(boardId, part.source_seq, w)
  }

  clear(boardId: string): void {
    this.boards.delete(boardId)
  }

  private complete(boardId: string, seq: number, w: Waiting): Sample | null {
    const parts = w.parts.filter(p => p !== undefined)
    const first = parts.at(0)
    if (!w.dart || !first || parts.length !== first.cameras || w.parts.length !== first.cameras) return null
    this.boards.get(boardId)?.delete(seq)
    const { cam: _cam, cameras: _cameras, camera: _camera, source_seq: _seq, ...common } = first
    const vision: VisionMeta = { ...common, cameras: parts.map(({ camera: { before: _b, after: _a, ...cam } }) => cam) }
    return {
      ...w.dart,
      boardId,
      before: parts.map(p => Buffer.from(p.camera.before, 'base64')),
      after: parts.map(p => Buffer.from(p.camera.after, 'base64')),
      vision,
    }
  }

  private waiting(boardId: string, seq: number): Waiting {
    let board = this.boards.get(boardId)
    if (!board) {
      board = new Map()
      this.boards.set(boardId, board)
    }
    let w = board.get(seq)
    if (!w) {
      w = { parts: [] }
      board.set(seq, w)
      // Drops the oldest past KEEP (a Map iterates in insertion order)
      for (const k of board.keys()) {
        if (board.size <= KEEP) break
        board.delete(k)
      }
    }
    return w
  }
}
