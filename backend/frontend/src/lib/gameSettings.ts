import { z } from 'zod'
import { BOT_SPEEDS, LEVEL_AVERAGE, type BotSpeed } from '$shared/botLevels'
import { COACH_TIER_IDS, type CoachTarget } from '$shared/coach/tiers'
import type { ScoreUpdates } from './heldScore.js'
import { QUALITIES, type QualityChoice } from './minigolf/quality.js'

/** In-game display and sound settings, cached per device in localStorage; the account-wide ones
 *  (`ACCOUNT_KEYS` in accountSettings.ts) also follow the signed-in account. */
export interface GameSettings {
  /** 3+ player Around the Clock: other players' targets as initials on the board. */
  showMarkers: boolean
  /** Suggested checkout darts in the empty slots, rings on the board, "Can finish". */
  checkoutSuggestions: boolean
  /** The double the player likes to finish on (1–20, 25 for the bull); null: the table's first
   *  route. Not in the settings drawer yet. */
  favouriteDouble: number | null
  visitSum: boolean
  chalkboard: boolean
  /** When the big score left counts down: after every dart, or once the visit is over. */
  scoreUpdates: ScoreUpdates
  /** 0–1 */
  volume: number
  soundHit: boolean
  /** Trebles get their own sound; off: they play the hit sound (when that's on). */
  soundTreble: boolean
  /** Only trebles of a number above this get the treble sound, the rest play the hit; 0–19, default 6 (T7 is the first), 0: every treble. */
  trebleAbove: number
  soundMiss: boolean
  soundSwitch: boolean
  soundBust: boolean
  /** Minigolf: the ball knocking into things and dropping into the cup. */
  soundBall: boolean
  /** The thrower's sound pack (a progression reward) when a dart lands or a visit busts. */
  /** A sound pack (perk id) for every dart on this screen; null: each thrower's own. */
  soundPack: string | null
  /** 0–1, the sound packs' own volume. */
  effectsVolume: number
  /** Minigolf: the direction wheel around the ball while aiming. */
  aimDial: boolean
  /** Minigolf: rolls slow down near the cup. */
  slowMotion: boolean
  /** Minigolf: how well this device draws the 3D hole (lib/minigolf/quality.ts). Per device, never
   *  synced to the account: a phone and the board's screen need different ones. */
  minigolfQuality: QualityChoice
  /** The match screen's input: the board or the keypad, as last picked; null until picked. */
  inputView: 'board' | 'entry' | null
  /** X01: the full-screen 180 callout (lib/callouts.ts). Per device: a phone and the board's screen may differ. */
  callout180: boolean
  /** X01: the game shot callouts, for a leg won and for the match. */
  calloutLeg: boolean
  calloutMatch: boolean
  /** X01: the caller says each visit. */
  callerOn: boolean
  /** The caller's voice: one of the user's packs (its id) or `builtin:<id>`; null for the default built-in voice. */
  callerVoice: string | null
  /** X01: the caller says what the next thrower requires when they can finish ("You require 121"). */
  callerCheckouts: boolean
  /** X01: the checkout call is said again while the thrower's score stays the same (after a bust or a no-score visit). */
  callerCheckoutRepeat: boolean
  /** A sound when a leg or the match is won: the player's own upload, else the built-in one. */
  winSounds: boolean
  /** 0–1, the win sounds' volume; per device like the caller's. */
  winVolume: number
  /** The match screen's board: drawn, or a camera's still of the real board under the marks
   *  (combined: the three cameras blended, each region from the sharpest). */
  boardView: BoardView
  /** The camera view the board-on-board toggle restores when switching back from Drawn. */
  lastCameraView: CameraView
  /** New game defaults: X01's start score, check-out, legs to win and throw order (bull off),
   *  pre-filled on the Play page. Values from X01's own settings. */
  x01StartScore: 301 | 501 | 701
  x01OutMode: 'straight' | 'double' | 'master'
  x01FirstTo: number
  x01BullOff: 'off' | 'wdc' | 'pdc'
  /** The tier the coach grades you as (shared/coach/tiers.ts); auto: the one your average over your last 100 legs suggests. */
  coachTarget: CoachTarget
  /** Dungeons & Darts: the music and sound effects volumes (0-1), muting both, and pausing them while the tab is hidden.
   *  Per device like the caller's volume. */
  dungeonMusic: number
  dungeonSfx: number
  dungeonMuted: boolean
  dungeonAudioFocusOnly: boolean
  /** The bot level (1-20, one scale for every mode) the player added last; null: never chose one. */
  botLevel: number | null
  /** The bot speed the player picked last; null: never chose one. */
  botSpeed: BotSpeed | null
  /** The board a new lobby seats you at while it is online and yours to use (Boards page); null: your usual one. */
  defaultBoard: string | null
}

export const BOARD_VIEWS = ['svg', 'cam1', 'cam2', 'cam3', 'combined'] as const
export type BoardView = (typeof BOARD_VIEWS)[number]

/** A camera view, i.e. every board view but the drawn one. */
const CAMERA_VIEWS = BOARD_VIEWS.filter((v): v is CameraView => v !== 'svg')
export type CameraView = Exclude<BoardView, 'svg'>

/** Labels shown in the settings drawer and the board's own toggle; kept in one place so they
 *  can't drift apart. */
export const BOARD_VIEW_LABELS: Record<BoardView, string> = {
  svg: 'Drawn',
  cam1: 'Cam 1',
  cam2: 'Cam 2',
  cam3: 'Cam 3',
  combined: 'Combined',
}

export const defaultSettings: GameSettings = {
  showMarkers: false,
  checkoutSuggestions: true,
  favouriteDouble: null,
  visitSum: true,
  chalkboard: true,
  scoreUpdates: 'dart',
  volume: 0.7,
  soundHit: false,
  soundTreble: false,
  trebleAbove: 6,
  soundMiss: false,
  soundSwitch: false,
  soundBust: false,
  soundBall: false,
  soundPack: null,
  effectsVolume: 0.5,
  aimDial: true,
  slowMotion: true,
  minigolfQuality: 'auto',
  inputView: null,
  callout180: true,
  calloutLeg: true,
  calloutMatch: true,
  callerOn: false,
  callerVoice: null,
  callerCheckouts: true,
  callerCheckoutRepeat: true,
  winSounds: true,
  winVolume: 0.7,
  boardView: 'svg',
  lastCameraView: 'combined',
  x01StartScore: 501,
  x01OutMode: 'double',
  x01FirstTo: 3,
  x01BullOff: 'off',
  coachTarget: 'auto',
  dungeonMusic: 0.4,
  dungeonSfx: 0.7,
  dungeonMuted: false,
  dungeonAudioFocusOnly: true,
  botLevel: null,
  botSpeed: null,
  defaultBoard: null,
}

export const SETTINGS_KEY = 'dartcade_game_settings'

/** Keys of the settings that are on/off switches. */
export type BooleanSettingKey = { [K in keyof GameSettings]: GameSettings[K] extends boolean ? K : never }[keyof GameSettings]

const d = defaultSettings
const flag = (def: boolean) => z.boolean().catch(def).default(def)
const unit = (def: number) =>
  z
    .number()
    .refine(Number.isFinite)
    .transform(v => Math.min(1, Math.max(0, v)))
    .catch(def)
    .default(def)
// Each setting falls back to its default on its own; unknown keys are dropped
const SettingsSchema = z
  .object({
    showMarkers: flag(d.showMarkers),
    checkoutSuggestions: flag(d.checkoutSuggestions),
    favouriteDouble: z
      .number()
      .int()
      .refine(v => (v >= 1 && v <= 20) || v === 25)
      .nullable()
      .catch(null)
      .default(null),
    visitSum: flag(d.visitSum),
    chalkboard: flag(d.chalkboard),
    scoreUpdates: z.enum(['dart', 'visit']).catch(d.scoreUpdates).default(d.scoreUpdates),
    volume: unit(d.volume),
    soundHit: flag(d.soundHit),
    soundTreble: flag(d.soundTreble),
    trebleAbove: z.number().int().min(0).max(19).catch(d.trebleAbove).default(d.trebleAbove),
    soundMiss: flag(d.soundMiss),
    soundSwitch: flag(d.soundSwitch),
    soundBust: flag(d.soundBust),
    soundBall: flag(d.soundBall),
    soundPack: z.string().min(1).nullable().catch(null).default(null),
    effectsVolume: unit(d.effectsVolume),
    aimDial: flag(d.aimDial),
    slowMotion: flag(d.slowMotion),
    minigolfQuality: z
      .enum(['auto', ...QUALITIES])
      .catch(d.minigolfQuality)
      .default(d.minigolfQuality),
    inputView: z.enum(['board', 'entry']).nullable().catch(null).default(null),
    callout180: flag(d.callout180),
    calloutLeg: flag(d.calloutLeg),
    calloutMatch: flag(d.calloutMatch),
    callerOn: flag(d.callerOn),
    callerVoice: z.string().min(1).nullable().catch(null).default(null),
    callerCheckouts: flag(d.callerCheckouts),
    callerCheckoutRepeat: flag(d.callerCheckoutRepeat),
    winSounds: flag(d.winSounds),
    winVolume: unit(d.winVolume),
    boardView: z.enum(BOARD_VIEWS).catch(d.boardView).default(d.boardView),
    lastCameraView: z.enum(CAMERA_VIEWS).catch(d.lastCameraView).default(d.lastCameraView),
    x01StartScore: z
      .union([z.literal(301), z.literal(501), z.literal(701)])
      .catch(d.x01StartScore)
      .default(d.x01StartScore),
    x01OutMode: z.enum(['straight', 'double', 'master']).catch(d.x01OutMode).default(d.x01OutMode),
    // At most 99, as the account takes it
    x01FirstTo: z
      .number()
      .int()
      .min(1)
      .transform(v => Math.min(99, v))
      .catch(d.x01FirstTo)
      .default(d.x01FirstTo),
    x01BullOff: z.enum(['off', 'wdc', 'pdc']).catch(d.x01BullOff).default(d.x01BullOff),
    coachTarget: z
      .enum(['auto', ...COACH_TIER_IDS])
      .catch(d.coachTarget)
      .default(d.coachTarget),
    dungeonMusic: unit(d.dungeonMusic),
    dungeonSfx: unit(d.dungeonSfx),
    dungeonMuted: flag(d.dungeonMuted),
    dungeonAudioFocusOnly: flag(d.dungeonAudioFocusOnly),
    // A level outside today's scale (it changed) falls back to null: the picker's default
    botLevel: z.number().int().min(1).max(LEVEL_AVERAGE.length).nullable().catch(null).default(null),
    botSpeed: z.enum(BOT_SPEEDS).nullable().catch(null).default(null),
    defaultBoard: z.string().min(1).nullable().catch(null).default(null),
  })
  .catch({ ...d })

/** Settings from untrusted data over the defaults; unknown keys and values of the wrong type are ignored. */
export function parseSettings(raw: unknown): GameSettings {
  return SettingsSchema.parse(raw ?? {})
}

/** Stored settings over the defaults; unknown keys and values of the wrong type are ignored. */
export function loadSettings(storage: Pick<Storage, 'getItem'> | null): GameSettings {
  try {
    return parseSettings(JSON.parse(storage?.getItem(SETTINGS_KEY) ?? 'null'))
  } catch {
    return { ...defaultSettings }
  }
}

export function saveSettings(storage: Pick<Storage, 'setItem'> | null, s: GameSettings): void {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(s))
  } catch {
    // Storage full or blocked: settings just don't persist
  }
}
