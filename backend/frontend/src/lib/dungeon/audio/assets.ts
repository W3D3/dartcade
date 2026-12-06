// Finds the audio files of the registry by id. `sfx/<id>.<ext>` is one sound, `sfx/<id>-2.<ext>`, `-3`, ... its
// variations (one is picked at random each play); `music/<track>.<ext>` is a track. When the same name exists in
// several formats the first of EXTENSIONS wins, so dropping in a real `.ogg` replaces a placeholder `.wav`.
// Vite hashes and serves the files; `no-inline` keeps even the small ones as files the browser caches.
import type { SfxId, TrackId } from './registry'

export const EXTENSIONS = ['ogg', 'mp3', 'wav'] as const

const files = import.meta.glob<string>('../../assets/dungeon/audio/{sfx,music}/*.{ogg,mp3,wav}', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
})

const isExt = (e: string): e is (typeof EXTENSIONS)[number] => EXTENSIONS.some(x => x === e)

export type AudioFile = { name: string; url: string; ext: (typeof EXTENSIONS)[number] }

function index(kind: 'sfx' | 'music'): Map<string, AudioFile[]> {
  const best = new Map<string, AudioFile>()
  for (const [path, url] of Object.entries(files)) {
    const m = new RegExp(`/${kind}/([^/]+)\\.(ogg|mp3|wav)$`).exec(path)
    if (!m) continue
    const [, name, ext] = m
    if (!isExt(ext)) continue
    const file: AudioFile = { name, url, ext }
    const had = best.get(name)
    if (!had || EXTENSIONS.indexOf(file.ext) < EXTENSIONS.indexOf(had.ext)) best.set(name, file)
  }
  const byId = new Map<string, AudioFile[]>()
  for (const file of [...best.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    const id = file.name.replace(/-\d+$/, '')
    byId.set(id, [...(byId.get(id) ?? []), file])
  }
  return byId
}

const SFX_FILES = index('sfx')
const MUSIC_FILES = index('music')

/** The files of a sound effect: the sound and its variations; empty when there is none. */
export const sfxFiles = (id: SfxId): readonly AudioFile[] => SFX_FILES.get(id) ?? []

/** The file of a music track, or null. */
export const trackFile = (id: TrackId): AudioFile | null => MUSIC_FILES.get(id)?.[0] ?? null
