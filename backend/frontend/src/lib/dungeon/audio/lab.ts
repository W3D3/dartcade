// What the admin sound lab lists: every music track and sound effect of the registry with the file behind it, and
// the presets that play a few of them in the order the game would. Built from the registries, so a new sound
// shows up in the lab by itself (`lab.test.ts` pins it).
import { sfxFiles, trackFile } from './assets'
import { MUSIC, SFX, SFX_IDS, TRACK_IDS, type SfxId, type TrackId } from './registry'

export type SoundEntry = ({ kind: 'music'; id: TrackId } | { kind: 'sfx'; id: SfxId }) & {
  label: string
  group: string
  /** The files found for it (a sound effect has one per variation). */
  files: string[]
  /** `placeholder`: the generated .wav of scripts/gen-dungeon-audio.mjs; else a real file dropped in. */
  source: 'placeholder' | 'file' | 'missing'
}

const sourceOf = (exts: string[]): SoundEntry['source'] =>
  exts.length === 0 ? 'missing' : exts.every(e => e === 'wav') ? 'placeholder' : 'file'

export const SOUND_ENTRIES: readonly SoundEntry[] = [
  ...TRACK_IDS.map((id): SoundEntry => {
    const f = trackFile(id)
    return {
      kind: 'music',
      id,
      label: MUSIC[id].label,
      group: 'Music',
      files: f ? [`${f.name}.${f.ext}`] : [],
      source: sourceOf(f ? [f.ext] : []),
    }
  }),
  ...SFX_IDS.map((id): SoundEntry => {
    const fs = sfxFiles(id)
    return {
      kind: 'sfx',
      id,
      label: SFX[id].label,
      group: SFX[id].group,
      files: fs.map(f => `${f.name}.${f.ext}`),
      source: sourceOf(fs.map(f => f.ext)),
    }
  }),
]

export type Preset = { id: string; label: string; steps: readonly (readonly [ms: number, id: SfxId])[] }

export const PRESETS: readonly Preset[] = [
  {
    id: 'visit',
    label: 'A visit: treble, double, miss',
    steps: [
      [0, 'dart.treble'],
      [80, 'pop.thunk'],
      [160, 'fx.hit'],
      [300, 'pop.chime'],
      [900, 'dart.double'],
      [980, 'pop.tick'],
      [1060, 'fx.hit'],
      [1500, 'dart.miss'],
    ],
  },
  {
    id: 'enemy-turn',
    label: "The enemies' turn",
    steps: [
      [0, 'telegraph'],
      [600, 'fx.slash'],
      [900, 'fx.block'],
      [1400, 'fx.goo'],
      [2000, 'fx.charge'],
      [3000, 'fx.shockwave'],
      [3300, 'hero.down'],
    ],
  },
  {
    id: 'room',
    label: 'Into a room, a kill and loot',
    steps: [
      [0, 'room.enter'],
      [900, 'kill'],
      [1500, 'coin'],
      [1650, 'coin'],
      [2200, 'artifact.rare'],
    ],
  },
]
