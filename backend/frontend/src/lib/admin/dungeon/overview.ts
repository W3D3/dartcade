// The Overview tab's numbers: what the game has, and what the saved content overrides.
import { ARTIFACT_IDS } from '$shared/dungeon/content/artifacts.js'
import { SEGMENT_ITEM_IDS } from '$shared/dungeon/content/segmentItems.js'
import { ENEMIES } from '$shared/dungeon/content/enemies.js'
import {
  EMPTY_ENEMIES,
  EMPTY_SEGMENTS,
  checkEnemies,
  checkSegments,
  enemiesDiff,
  segmentsDiff,
  type ContentPart,
} from '$shared/dungeon/content/overrides.js'

/** What the content API answers for a part (the fields the Overview reads). */
export type PartState = { saved: unknown; problems: string[]; savedBy: string | null; savedAt: string | null }

export type PartSummary = {
  part: ContentPart
  title: string
  /** Ids the saved document overrides or adds (the start board counts as one). */
  overrides: number
  /** The stored document no longer passes the schema, so runs play the code's content. */
  broken: boolean
  savedBy: string | null
  savedAt: string | null
}

export type Overview = {
  counts: { enemies: number; artifacts: number; segmentItems: number }
  parts: PartSummary[]
  /** Parts with something saved over the code. */
  overridden: PartSummary[]
  /** The newest save of any part. */
  last: { by: string | null; at: string } | null
}

export function summarize(states: { segments: PartState | null; enemies: PartState | null }): Overview {
  const seg = checkSegments(states.segments?.saved).doc ?? EMPTY_SEGMENTS
  const ene = checkEnemies(states.enemies?.saved).doc ?? EMPTY_ENEMIES
  const sd = segmentsDiff(seg)
  const ed = enemiesDiff(ene)
  const part = (part: ContentPart, title: string, s: PartState | null, overrides: number): PartSummary => ({
    part,
    title,
    overrides,
    broken: (s?.problems.length ?? 0) > 0,
    savedBy: s?.savedBy ?? null,
    savedAt: s?.savedAt ?? null,
  })
  const parts = [
    part('enemies', 'Enemies', states.enemies, ed.changed.length + ed.added.length),
    part('segments', 'Segment items', states.segments, sd.changed.length + sd.added.length + (sd.board ? 1 : 0)),
  ]
  const saved = parts.filter(p => p.savedAt && p.overrides > 0).sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''))
  return {
    counts: {
      enemies: new Set([...Object.keys(ENEMIES), ...Object.keys(ene.enemies)]).size,
      artifacts: ARTIFACT_IDS.length,
      segmentItems: new Set([...SEGMENT_ITEM_IDS, ...Object.keys(seg.items)]).size,
    },
    parts,
    overridden: parts.filter(p => p.overrides > 0),
    last: saved[0]?.savedAt ? { by: saved[0].savedBy, at: saved[0].savedAt } : null,
  }
}
