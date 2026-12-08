// The effects list's reset control: which delays a player picks from. Which effects may reset, and why not, is the
// server's rule (`$shared/lights/reset.ts`).
import { RESET_AFTER_MS } from '$shared/lights/index.js'

/** The delays offered, the default among them. */
export const RESET_CHOICES = [1000, RESET_AFTER_MS.default, 2000, 3000] as const

/** 1500 → '1.5 s'. */
export const resetLabel = (ms: number): string => `${Number((ms / 1000).toFixed(1))} s`
