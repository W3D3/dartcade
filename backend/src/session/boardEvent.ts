import { z } from 'zod'
import { DartCorrectedDataSchema, DartDetectedDataSchema, DartSchema } from '../schema/zod.js'
import { withoutFalsePosition } from '../shared/board.js'
import type { BoardEvent } from './types.js'

// Bridge events arrive as untyped JSON (live or from the DB). The dart events, whose data
// the games read, are parsed with the zod schemas generated from schema/adbridge-v1.json;
// unknown fields are stripped.

// Board Manager 2 camelCases the bed ("singleInner"), and bridges from before they named it the
// schema's way pass that on: any casing of a schema bed reads as that bed
const BED = DartSchema.shape.segment.shape.bed
const BEDS = new Map(BED.options.map(b => [b.toLowerCase(), b]))
const AnyCaseBed = z
  .string()
  .transform(b => BEDS.get(b.toLowerCase()) ?? b)
  .pipe(BED)
const DartIn = DartSchema.extend({ segment: DartSchema.shape.segment.extend({ bed: AnyCaseBed }) })
const DartDetectedIn = DartDetectedDataSchema.extend({ dart: DartIn })
const DartCorrectedIn = DartCorrectedDataSchema.extend({ dart: DartIn, previous: DartIn })

/**
 * The board event for a bridge event of this kind, or null when the games don't use
 * the kind (or its dart data doesn't match the bridge schema).
 */
export function parseBoardEvent(kind: string, data: unknown): BoardEvent | null {
  switch (kind) {
    case 'dart.detected': {
      const r = DartDetectedIn.safeParse(data)
      return r.success ? { kind, data: { ...r.data, dart: withoutFalsePosition(r.data.dart) } } : null
    }
    case 'dart.corrected': {
      const r = DartCorrectedIn.safeParse(data)
      if (!r.success) return null
      return { kind, data: { ...r.data, dart: withoutFalsePosition(r.data.dart), previous: withoutFalsePosition(r.data.previous) } }
    }
    case 'visit.opened':
    case 'takeout.finished':
    case 'visit.cleared':
    case 'board.resync':
    case 'board.status':
      return { kind, data }
    default:
      return null
  }
}

// board.status is display-only: each field falls back on its own
const BoardStatusSchema = z
  .object({
    status: z.string().catch(''),
    running: z.boolean().catch(false),
    event: z.string().catch(''),
  })
  .catch({ status: '', running: false, event: '' })

/** The board.status fields the session keeps; absent (or mistyped) fields get defaults. */
export function readBoardStatus(data: unknown): { status: string; running: boolean; event: string } {
  return BoardStatusSchema.parse(data)
}
