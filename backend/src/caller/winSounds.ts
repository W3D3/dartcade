// A player's own leg and match win sounds: one MP3 each, counted with their voice packs against
// one storage limit, played only on their own screens.
// Design: docs/superpowers/specs/2026-12-14-win-sounds.md

import type { Kysely } from 'kysely'
import type { Database, WinSoundKind } from '../db/schema.js'
import { listWinSounds, putWinSound, type WinSoundRow } from '../db/winSounds.js'
import { mp3Frames } from './autodarts.js'
import { usage, VoiceLimitError } from './service.js'

export const WIN_SOUND_MAX_BYTES = 1024 * 1024
export const WIN_SOUND_MAX_SECONDS = 10
// Samples in one MPEG-1 Layer III frame
const FRAME_SAMPLES = 1152

export type WinSound = { bytes: number; updatedAt: string }
export type WinSounds = Record<WinSoundKind, WinSound | null>

/** An upload that isn't a short enough MP3. */
export class WinSoundError extends Error {}

/** Seconds of audio in an MP3, read from its frames; throws a WinSoundError for anything else. */
export function mp3Seconds(bytes: Uint8Array): number {
  let mp3: ReturnType<typeof mp3Frames>
  try {
    mp3 = mp3Frames(bytes)
  } catch {
    throw new WinSoundError('Not an MP3 file')
  }
  return (mp3.frames.length * FRAME_SAMPLES) / mp3.sampleRate
}

const view = (r: WinSoundRow): WinSound => ({ bytes: r.size, updatedAt: r.created_at.toISOString() })

export async function winSounds(db: Kysely<Database>, userId: string): Promise<WinSounds> {
  const out: WinSounds = { leg: null, match: null }
  for (const r of await listWinSounds(db, userId)) out[r.kind] = view(r)
  return out
}

/**
 * Checks and stores the user's sound of this kind, replacing the old one (whose bytes don't count
 * against the new one). Throws a WinSoundError for a bad file and a VoiceLimitError when it doesn't fit.
 */
export async function saveWinSound(
  db: Kysely<Database>,
  userId: string,
  kind: WinSoundKind,
  bytes: Buffer,
  limitBytes: number,
): Promise<WinSound> {
  if (limitBytes === 0) throw new VoiceLimitError(0, 0)
  if (bytes.length > WIN_SOUND_MAX_BYTES) throw new WinSoundError('The file is over 1 MB')
  if (mp3Seconds(bytes) > WIN_SOUND_MAX_SECONDS) throw new WinSoundError(`The sound is longer than ${WIN_SOUND_MAX_SECONDS} seconds`)
  const [all, old] = await Promise.all([usage(db, userId), winSounds(db, userId)])
  const used = all - (old[kind]?.bytes ?? 0)
  if (used + bytes.length > limitBytes) throw new VoiceLimitError(used, limitBytes, bytes.length, 'sound')
  return view(await putWinSound(db, userId, kind, 'audio/mpeg', bytes))
}
