// The leg and match win sounds: decided from consecutive snapshots, like the caller, by the match screen
// (routes/GameDisplay.svelte) and the big screen (lib/bigscreen/audio.ts). Each screen plays its own
// settings' sounds, never another player's upload. Design: docs/superpowers/specs/2026-12-14-win-sounds.md
import { z } from 'zod'
import { api } from '../api/client.js'
import type { components } from '../api/schema.js'
import type { GameSettings } from '../gameSettings.js'
import { createSounds } from '../sounds.js'
import type { Snapshot } from '../ws.js'
import { isUncounted } from '$shared/gameNames.js'
import { legsPlayed } from '$shared/visitOutcome.js'
import type { Call } from './calls.js'
import { createCaller } from './player.js'
import type { Clips } from './voices.js'

export type WinKind = 'leg' | 'match'
export type WinSounds = components['schemas']['WinSounds']
export type WinSound = components['schemas']['WinSound']

/** Legs won so far in a game played in legs; null for a mode without them. */
function legsOf(s: Snapshot): number | null {
  return s.gameId === 'x01' || s.gameId === 'cricket' ? legsPlayed(s.game) : null
}

/** The win a step from `prev` to `next` of one game reveals: the match ending with a winner at the board
 *  (not aborted, voided or forfeited; not a co-op run or a mission), else a leg won that doesn't end it. */
export function winEvent(prev: Snapshot | null, next: Snapshot): WinKind | null {
  if (prev?.sessionId !== next.sessionId || isUncounted(next.gameId)) return null
  if (prev.status === 'active' && next.status === 'finished') {
    return next.voided || next.results?.some(r => r.forfeited) ? null : 'match'
  }
  // The leg that wins the match is held for Finish: it plays the match sound then, not a leg sound now
  if (next.status !== 'active' || next.finishPending) return null
  const before = legsOf(prev)
  const after = legsOf(next)
  return before !== null && after !== null && after > before ? 'leg' : null
}

/** Where the signed-in user's own upload is fetched from; a new upload gets a new address. */
export const winSoundUrl = (kind: WinKind, s: WinSound) => `/api/me/win-sounds/${kind}?v=${encodeURIComponent(s.updatedAt)}`

/** The signed-in user's uploads; null when they can't be read (signed out, offline). */
export async function fetchWinSounds(): Promise<WinSounds | null> {
  const { data } = await api.GET('/api/me/win-sounds')
  return data ?? null
}

const ErrorBody = z.object({ error: z.string() })

/** Uploads an MP3 as the user's sound of this kind, replacing theirs; resolves to what went wrong, null when it took. */
export async function uploadWinSound(kind: WinKind, file: Blob): Promise<string | null> {
  try {
    const res = await fetch(`/api/me/win-sounds/${kind}`, {
      method: 'PUT',
      body: file,
      headers: { 'content-type': 'audio/mpeg' },
      credentials: 'same-origin',
    })
    if (res.ok) return null
    // The server says why (not an MP3, too long, over the storage limit)
    const body = ErrorBody.safeParse(await res.json().catch(() => null))
    return body.success ? body.data.error : "The sound couldn't be uploaded."
  } catch {
    return "The sound couldn't be uploaded. Check the connection."
  }
}

/** Removes the user's sound of this kind (the built-in one plays again); false when that failed. */
export async function removeWinSound(kind: WinKind): Promise<boolean> {
  try {
    const { response } = await api.DELETE('/api/me/win-sounds/{kind}', { params: { path: { kind } } })
    return response.ok
  } catch {
    return false
  }
}

/** The clips a caller plays for the user's uploads, one key per kind that has one. */
export const uploadClips = (u: WinSounds | null): Clips =>
  Object.fromEntries((['leg', 'match'] as const).flatMap(k => (u?.[k] ? [[k, [winSoundUrl(k, u[k])]]] : [])))

export function createWinSounds(o: {
  settings: () => Pick<GameSettings, 'winSounds' | 'winVolume'>
  /** The uploads to play instead of the built-in sounds. */
  uploads: Promise<WinSounds | null>
  /** Plays an upload; by default a caller of its own (fetched, trimmed and cached once). */
  files?: { say(call: Call, clips: Promise<Clips | null>): unknown; stop(): void }
  builtin?: Pick<ReturnType<typeof createSounds>, 'legWin' | 'matchWin'>
  /** The winsounds.enabled flag; off, nothing plays. */
  enabled?: () => boolean
}) {
  const volume = () => o.settings().winVolume
  const files = o.files ?? createCaller(volume)
  const builtin = o.builtin ?? createSounds(volume)
  const clips = o.uploads.then(uploadClips, (): Clips => ({}))
  // One sound per leg and per match: a leg undone and won again stays quiet
  const played = new Set<string>()
  return {
    onSnapshot(prev: Snapshot | null, next: Snapshot) {
      const kind = winEvent(prev, next)
      if (!kind || !o.settings().winSounds || !(o.enabled?.() ?? true)) return
      const key = `${next.sessionId}:${kind === 'leg' ? legsOf(next) : 'match'}`
      if (played.has(key)) return
      played.add(key)
      void play(kind)
    },
    stop() {
      files.stop()
    },
  }

  async function play(kind: WinKind) {
    if (kind in (await clips)) files.say([[kind]], clips)
    else if (kind === 'leg') builtin.legWin()
    else builtin.matchWin()
  }
}
