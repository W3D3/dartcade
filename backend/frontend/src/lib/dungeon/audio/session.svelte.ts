// One engine for the page, and the hook a Dungeon screen calls to switch it on: it listens for the first gesture,
// follows the player's volumes and stops the sound when the screen goes. A screen that never calls it (the
// big screen, which is view only) leaves the engine locked, so every cue is silent there.
import type { GameSettings } from '$lib/gameSettings.js'
import type { Cue } from './cues'
import { AudioEngine, type Levels } from './engine'

export const dungeonAudio = new AudioEngine()

export const levelsOf = (s: GameSettings): Levels => ({
  music: s.dungeonMusic,
  sfx: s.dungeonSfx,
  muted: s.dungeonMuted,
  focusedOnly: s.dungeonAudioFocusOnly,
})

/** Call in a component's script: the engine listens while the component lives and follows `settings`. */
export function useDungeonAudio(settings: () => GameSettings, engine: AudioEngine = dungeonAudio): AudioEngine {
  $effect(() => {
    const off = engine.attach()
    return () => {
      off()
      engine.stopAll()
    }
  })
  $effect(() => engine.configure(levelsOf(settings())))
  return engine
}

/** Plays what a cue function returned, on the page's engine. */
export function playCues(cues: readonly Cue[], engine: AudioEngine = dungeonAudio): void {
  for (const c of cues) engine.play(c.id, { rate: c.rate })
}
