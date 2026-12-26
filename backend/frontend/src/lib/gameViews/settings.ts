// Which rows the in-game settings drawer offers, per game: only options the game uses.
import type { GameSettings } from '../gameSettings.js'
import { isGameId, type GameId } from '$shared/gameNames'

type Key = keyof GameSettings
export interface DrawerRows {
  /** Display switches, in order (Board view follows them in every game). */
  display: Key[]
  /** Sound effect checkboxes, in order. */
  sounds: Key[]
}

const dartSounds: Key[] = ['soundHit', 'soundTreble', 'soundMiss', 'soundSwitch']
const withBust: Key[] = ['soundHit', 'soundTreble', 'soundMiss', 'soundSwitch', 'soundBust']
/** The leg and match win sounds (lib/caller/winSounds.ts): every mode with a winner. */
const wins = (keys: Key[]): Key[] => [...keys, 'winSounds']

const rows = {
  x01: { display: ['checkoutSuggestions', 'visitSum', 'chalkboard', 'callout180', 'calloutLeg', 'calloutMatch'], sounds: wins(withBust) },
  atc: { display: ['showMarkers'], sounds: wins(dartSounds) },
  minigolf: { display: ['aimDial', 'slowMotion'], sounds: wins(['soundHit', 'soundMiss', 'soundSwitch', 'soundBall']) },
  p121: { display: ['checkoutSuggestions'], sounds: wins(withBust) },
  catch40: { display: ['checkoutSuggestions'], sounds: wins(withBust) },
  // A lost life plays the bust sound
  hilo: { display: [], sounds: wins(withBust) },
  cricket: { display: [], sounds: wins(dartSounds) },
  mission: { display: [], sounds: dartSounds },
  shanghai: { display: [], sounds: wins(dartSounds) },
  bobs27: { display: [], sounds: wins(dartSounds) },
  soccer: { display: [], sounds: wins(dartSounds) },
  killer: { display: [], sounds: wins(dartSounds) },
  dungeon: { display: [], sounds: dartSounds },
  // A bust is the wrong wire; co-op has no winner to play a win sound for
  defuse: { display: [], sounds: withBust },
} satisfies Record<GameId, DrawerRows>

export const drawerRows = (gameId: string): DrawerRows => (isGameId(gameId) ? rows[gameId] : { display: [], sounds: dartSounds })
