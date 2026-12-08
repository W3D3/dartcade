import { z } from 'zod'
import { deviceStore } from './storage.js'

// The correction lens's settings (Settings → Game preferences → Corrections). Per device, not synced to
// the account: they are about the screen and the hand on it (a phone's finger, a desktop's mouse). Kept
// under their own key and read straight by the board (DartBoard), so a change in Settings shows in a
// running match at once and the match screen's own settings never write over them.

export const LENS_ZOOMS = [2, 3, 4, 5] as const
export const LENS_SIZES = ['small', 'medium', 'large'] as const
/** Where the lens floats on touch: above the finger, beside it, or no lens (the keyboard's lens stays). */
export const LENS_TOUCH = ['above', 'side', 'off'] as const

export type LensPrefs = {
  zoom: (typeof LENS_ZOOMS)[number]
  size: (typeof LENS_SIZES)[number]
  touch: (typeof LENS_TOUCH)[number]
  /** The segment's name in the lens's rim. */
  label: boolean
  /** A dart moved under the lens lands in the middle of its segment. */
  snap: boolean
  /** A short buzz when the lens's spot crosses into another segment (where the device can). */
  haptic: boolean
}

export const LENS_DEFAULTS: LensPrefs = { zoom: 3, size: 'medium', touch: 'above', label: true, snap: false, haptic: true }

export const LENS_KEY = 'dartcade_lens'

const d = LENS_DEFAULTS
const flag = (def: boolean) => z.boolean().catch(def).default(def)
// Each setting falls back to its default on its own; unknown keys are dropped
const Schema = z
  .object({
    zoom: z
      .union([z.literal(2), z.literal(3), z.literal(4), z.literal(5)])
      .catch(d.zoom)
      .default(d.zoom),
    size: z.enum(LENS_SIZES).catch(d.size).default(d.size),
    touch: z.enum(LENS_TOUCH).catch(d.touch).default(d.touch),
    label: flag(d.label),
    snap: flag(d.snap),
    haptic: flag(d.haptic),
  })
  .catch({ ...d })

/** Stored lens settings over the defaults. */
export function loadLensPrefs(storage: Pick<Storage, 'getItem'> | null): LensPrefs {
  try {
    return Schema.parse(JSON.parse(storage?.getItem(LENS_KEY) ?? 'null') ?? {})
  } catch {
    return { ...d }
  }
}

export function saveLensPrefs(storage: Pick<Storage, 'setItem'> | null, p: LensPrefs): void {
  try {
    storage?.setItem(LENS_KEY, JSON.stringify(p))
  } catch {
    // Storage full or blocked: the settings just don't persist
  }
}

/** This device's lens settings, one for the page: the Settings card writes them, the board reads them. */
export const lensPrefs: LensPrefs = $state(loadLensPrefs(deviceStore()))

/** Changes some of them and keeps them on this device. */
export function setLensPrefs(change: Partial<LensPrefs>): void {
  Object.assign(lensPrefs, change)
  saveLensPrefs(deviceStore(), { ...lensPrefs })
}
