// Settings' Game preferences: what applies to every game (General) and what only one mode uses.
// A mode with a row in MODE_PREFS gets its own group, so a new mode with settings shows up by
// adding one entry here (the in-game drawer's own table is lib/gameViews/settings.ts).
import type { GameMode } from '$lib/gameModes'
import type { GameSettings } from '$lib/gameSettings.js'
import { isGameId, type GameId } from '$shared/gameNames'

export type PrefSwitch = {
  key: keyof Pick<
    GameSettings,
    'checkoutSuggestions' | 'visitSum' | 'chalkboard' | 'callout180' | 'calloutLeg' | 'calloutMatch' | 'showMarkers'
  >
  label: string
  sub: string
}

export const GENERAL_SWITCHES: PrefSwitch[] = [
  {
    key: 'checkoutSuggestions',
    label: 'Checkout suggestions',
    sub: 'X01, 121 Checkout and Catch 40: the finish or the setup dart, on the player cards and in the dart slots',
  },
]

export type ModePrefs = {
  switches: PrefSwitch[]
  /** The mode's New game defaults card (X01's, read from the backend's option lists) */
  newGameDefaults?: true
  /** The mode's sound controls (Dungeons & Darts) */
  audio?: true
}

export const MODE_PREFS = {
  x01: {
    switches: [
      { key: 'visitSum', label: 'Visit sum', sub: 'Big total of the current visit' },
      { key: 'chalkboard', label: 'Chalkboard', sub: 'Scored and left for every visit this leg' },
      { key: 'callout180', label: '180 animation', sub: 'A full-screen “One hundred and eighty!” when someone throws one' },
      { key: 'calloutLeg', label: 'Leg won animation', sub: '“Game shot and the 2nd leg” with the checkout' },
      { key: 'calloutMatch', label: 'Match won animation', sub: '“Game shot and the match” with the winner’s numbers' },
    ],
    newGameDefaults: true,
  },
  atc: { switches: [{ key: 'showMarkers', label: "Other players' targets", sub: 'Their next number on the board' }] },
  dungeon: { switches: [], audio: true },
} satisfies Partial<Record<GameId, ModePrefs>>

const PREFS: Partial<Record<GameId, ModePrefs>> = MODE_PREFS

/** The modes (as `shownModes` lists them: flags applied) that have player-level settings. */
export function prefModes(modes: readonly GameMode[]): (GameMode & { prefs: ModePrefs })[] {
  return modes.flatMap(m => {
    const prefs = isGameId(m.id) ? PREFS[m.id] : undefined
    return prefs && m.available ? [{ ...m, prefs }] : []
  })
}
